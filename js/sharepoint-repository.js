/**
 * SharePoint repository for ABF Tracker.
 *
 * - Uses authenticated browser context (`credentials: include`).
 * - Maps ABF schema collections to SharePoint lists defined in runtime config.
 * - Performs upsert saves (no hard deletes).
 * - Keeps concurrency marker in ABF_SystemState.
 */
window.ABF = window.ABF || {};
window.ABF.sharepointRepository = (function () {
  'use strict';

  function SpRepoError(message, code, detail) {
    var e = new Error(message);
    e.name = 'SharePointRepositoryError';
    e.code = code || 'sharepoint_error';
    e.detail = detail || null;
    return e;
  }

  function cfg() {
    return (window.ABF.config && window.ABF.config.get && window.ABF.config.get()) || {};
  }

  function siteUrl() {
    var c = cfg();
    var site = c.sharepoint && c.sharepoint.site_url;
    return (typeof site === 'string' && site.trim()) ? site.trim().replace(/\/+$/, '') : '';
  }

  function requireConfigured() {
    if (!siteUrl()) {
      throw SpRepoError(
        'SharePoint repository is not configured. Missing sharepoint_site_url in ABF runtime config.',
        'missing_site_url'
      );
    }
  }

  function listConfig() {
    var c = cfg();
    return (c.sharepoint && c.sharepoint.lists) || {};
  }

  function entityMap() {
    var l = listConfig();
    return {
      users: { list: l.users, key: 'app_id', toItem: toUsersItem, fromItem: fromUsersItem },
      settings: { list: l.settings, key: 'setting_key', toItem: toSettingsItem, fromItem: fromSettingsItem },
      lifetime_profiles: { list: l.lifetime_profiles, key: 'app_id', toItem: toGenericIdItem, fromItem: fromGenericIdItem },
      abf_grades: { list: l.abf_grades, key: 'app_id', toItem: toGenericIdItem, fromItem: fromGenericIdItem },
      projects: { list: l.projects, key: 'app_id', toItem: toGenericIdItem, fromItem: fromGenericIdItem },
      buildups: { list: l.buildups, key: 'app_id', toItem: toGenericIdItem, fromItem: fromGenericIdItem },
      locations: { list: l.locations, key: 'app_id', toItem: toGenericIdItem, fromItem: fromGenericIdItem },
      roll_pairs: { list: l.roll_pairs, key: 'app_id', toItem: toGenericIdItem, fromItem: fromGenericIdItem },
      rolls: { list: l.rolls, key: 'app_id', toItem: toGenericIdItem, fromItem: fromGenericIdItem },
      condition_periods: { list: l.condition_periods, key: 'app_id', toItem: toGenericIdItem, fromItem: fromGenericIdItem },
      substrate_lots: { list: l.substrate_lots, key: 'app_id', toItem: toSubstrateLotItem, fromItem: fromSubstrateLotItem },
      usage_runs: { list: l.usage_runs, key: 'app_id', toItem: toUsageRunsItem, fromItem: fromUsageRunsItem },
      length_measurements: { list: l.length_measurements, key: 'app_id', toItem: toGenericIdItem, fromItem: fromGenericIdItem },
      pet2edge_values: { list: l.pet2edge_values, key: 'app_id', toItem: toGenericIdItem, fromItem: fromGenericIdItem },
      audit_log: { list: l.audit_log, key: 'app_id', toItem: toAuditItem, fromItem: fromAuditItem },
      legacy_id_map: { list: l.legacy_id_map, key: 'old_id', toItem: toLegacyMapItem, fromItem: fromLegacyMapItem },
      system_state: { list: l.system_state, key: 'state_key', toItem: toSystemStateItem, fromItem: fromSystemStateItem }
    };
  }

  function ensureMapsConfigured() {
    var map = entityMap();
    var missing = Object.keys(map).filter(function (k) { return !map[k].list; });
    if (missing.length) {
      throw SpRepoError(
        'One or more SharePoint list names are missing in runtime config: ' + missing.join(', '),
        'missing_list_names',
        { missing: missing }
      );
    }
    return map;
  }

  function encodeQuote(v) {
    return String(v).replace(/'/g, "''");
  }

  function safeJson(v) {
    return JSON.stringify(v === undefined ? null : v);
  }

  function parseJson(v, fallback) {
    if (v === null || v === undefined || v === '') return fallback;
    try { return JSON.parse(v); } catch (e) { return fallback; }
  }

  function bool(v) { return v === true || v === 1 || v === '1'; }

  function baseHeaders(extra) {
    return Object.assign({ Accept: 'application/json;odata=nometadata' }, extra || {});
  }

  function request(path, options) {
    requireConfigured();
    var url = siteUrl() + path;
    var headers = baseHeaders((options && options.headers) || {});
    return fetch(url, Object.assign({}, options || {}, { headers: headers, credentials: 'include' }))
      .then(function (res) {
        if (!res.ok) {
          throw SpRepoError(
            'SharePoint request failed (' + res.status + ') for ' + path,
            'http_' + res.status,
            { status: res.status, path: path }
          );
        }
        return res;
      });
  }

  function requestJson(path, options) {
    return request(path, options).then(function (res) {
      return res.status === 204 ? null : res.json();
    });
  }

  function listPathByTitle(title) {
    return "/_api/web/lists/GetByTitle('" + encodeQuote(title) + "')";
  }

  function fetchAllItemsByTitle(title) {
    var base = listPathByTitle(title) + '/items?$top=5000';
    var all = [];
    function run(next) {
      return requestJson(next).then(function (payload) {
        var rows = (payload && payload.value) ? payload.value : [];
        for (var i = 0; i < rows.length; i++) all.push(rows[i]);
        var link = payload && payload['@odata.nextLink'];
        if (!link) return all;
        if (link.indexOf('http') === 0) {
          link = link.replace(siteUrl(), '');
        }
        return run(link);
      });
    }
    return run(base);
  }

  function getDigest() {
    return requestJson('/_api/contextinfo', { method: 'POST' }).then(function (x) {
      var info = x && x.GetContextWebInformation;
      if (!info || !info.FormDigestValue) {
        throw SpRepoError('Could not obtain SharePoint request digest.', 'missing_digest');
      }
      return info.FormDigestValue;
    });
  }

  function findItemByKey(title, keyField, keyValue) {
    var filter = "$filter=" + encodeURIComponent(keyField + " eq '" + String(keyValue).replace(/'/g, "''") + "'");
    var select = '$select=Id,' + keyField;
    var q = listPathByTitle(title) + '/items?' + select + '&' + filter + '&$top=1';
    return requestJson(q).then(function (payload) {
      var rows = (payload && payload.value) ? payload.value : [];
      return rows.length ? rows[0] : null;
    });
  }

  function createItem(title, body, digest) {
    return requestJson(listPathByTitle(title) + '/items', {
      method: 'POST',
      headers: baseHeaders({
        'Content-Type': 'application/json;odata=nometadata',
        'X-RequestDigest': digest
      }),
      body: JSON.stringify(body)
    });
  }

  function updateItem(title, itemId, body, digest) {
    return requestJson(listPathByTitle(title) + '/items(' + itemId + ')', {
      method: 'POST',
      headers: baseHeaders({
        'Content-Type': 'application/json;odata=nometadata',
        'X-RequestDigest': digest,
        'IF-MATCH': '*',
        'X-HTTP-Method': 'MERGE'
      }),
      body: JSON.stringify(body)
    });
  }

  function upsertByKey(title, keyField, keyValue, body, digest) {
    return findItemByKey(title, keyField, keyValue).then(function (existing) {
      if (existing && existing.Id) {
        return updateItem(title, existing.Id, body, digest).then(function () {
          return { action: 'update', id: existing.Id };
        });
      }
      return createItem(title, body, digest).then(function (created) {
        return { action: 'create', id: created && created.Id ? created.Id : null };
      });
    });
  }

  function withTitle(item, titleFallback) {
    var out = Object.assign({}, item || {});
    out.Title = out.Title || out.name || out.id || out.app_id || titleFallback || 'ABF';
    return out;
  }

  function stripSystemFields(x) {
    var out = {};
    Object.keys(x || {}).forEach(function (k) {
      if (k === 'Id' || k === 'ID' || k === 'Title' || k === '@odata.etag') return;
      out[k] = x[k];
    });
    return out;
  }

  // ----- serializers -----
  function toUsersItem(row) {
    return withTitle({
      app_id: row.id,
      name: row.name,
      active: !!row.active,
      is_admin: !!row.is_admin
    }, row.name || row.id);
  }

  function fromUsersItem(item) {
    return {
      id: item.app_id,
      name: item.name,
      active: bool(item.active),
      is_admin: bool(item.is_admin)
    };
  }

  function toSettingsItem(row) {
    return withTitle({
      setting_key: row.key,
      value_json: row.value_json,
      version: row.version || 1
    }, row.key);
  }

  function fromSettingsItem(item) {
    return {
      key: item.setting_key,
      value_json: item.value_json,
      version: item.version || 1
    };
  }

  function toGenericIdItem(row) {
    var out = stripSystemFields(row);
    out.app_id = row.id;
    delete out.id;
    return withTitle(out, row.name || row.id);
  }

  function fromGenericIdItem(item) {
    var out = stripSystemFields(item);
    out.id = item.app_id;
    delete out.app_id;
    return out;
  }

  function toSubstrateLotItem(row) {
    var out = toGenericIdItem(row);
    if (Object.prototype.hasOwnProperty.call(row, 'panel_size')) {
      out.panel_size_json = safeJson(row.panel_size);
      delete out.panel_size;
    }
    return out;
  }

  function fromSubstrateLotItem(item) {
    var out = fromGenericIdItem(item);
    out.panel_size = parseJson(item.panel_size_json, null);
    delete out.panel_size_json;
    return out;
  }

  function toUsageRunsItem(row) {
    var out = toGenericIdItem(row);
    if (Object.prototype.hasOwnProperty.call(row, 'rolls_affected')) {
      out.rolls_affected_json = safeJson(row.rolls_affected || []);
      delete out.rolls_affected;
    }
    return out;
  }

  function fromUsageRunsItem(item) {
    var out = fromGenericIdItem(item);
    out.rolls_affected = parseJson(item.rolls_affected_json, []);
    delete out.rolls_affected_json;
    return out;
  }

  function toAuditItem(row) {
    return withTitle({
      app_id: row.id,
      ts: row.ts,
      user_id: row.user_id || null,
      entity: row.entity,
      entity_id: row.entity_id || null,
      action: row.action,
      field_name: row.field || null,
      old_value_json: safeJson(row.old_value),
      new_value_json: safeJson(row.new_value),
      reason: row.reason || null
    }, row.entity || row.id);
  }

  function fromAuditItem(item) {
    return {
      id: item.app_id,
      ts: item.ts,
      user_id: item.user_id || null,
      entity: item.entity,
      entity_id: item.entity_id || null,
      action: item.action,
      field: item.field_name || null,
      old_value: parseJson(item.old_value_json, null),
      new_value: parseJson(item.new_value_json, null),
      reason: item.reason || null
    };
  }

  function toLegacyMapItem(row) {
    return withTitle({
      old_id: row.old_id,
      new_entity: row.new_entity,
      new_id: row.new_id
    }, row.old_id);
  }

  function fromLegacyMapItem(item) {
    return {
      old_id: item.old_id,
      new_entity: item.new_entity,
      new_id: item.new_id
    };
  }

  function toSystemStateItem(row) {
    return withTitle({
      state_key: row.state_key,
      state_value_json: row.state_value_json,
      version: row.version || 1,
      updated_ts: row.updated_ts || new Date().toISOString()
    }, row.state_key);
  }

  function fromSystemStateItem(item) {
    return {
      state_key: item.state_key,
      state_value_json: item.state_value_json,
      version: item.version || 1,
      updated_ts: item.updated_ts || null
    };
  }

  function listTitlesFromConfig() {
    var map = ensureMapsConfigured();
    return Object.keys(map).map(function (k) { return map[k].list; });
  }

  function checkSite() {
    return requestJson('/_api/web?$select=Id,Title,Url').then(function (web) {
      return {
        id: web.Id || null,
        title: web.Title || null,
        url: web.Url || null
      };
    });
  }

  function checkOneList(title) {
    var p = listPathByTitle(title) + '?$select=Id,Title,ItemCount';
    return requestJson(p).then(function (row) {
      return {
        title: row.Title || title,
        id: row.Id || null,
        itemCount: typeof row.ItemCount === 'number' ? row.ItemCount : null,
        ok: true
      };
    }).catch(function (e) {
      return {
        title: title,
        ok: false,
        error: e && e.message ? e.message : 'List check failed',
        code: e && e.code ? e.code : 'list_check_failed'
      };
    });
  }

  function listMetadata() {
    var configuredLists = listTitlesFromConfig();
    return checkSite().then(function (site) {
      return Promise.all(configuredLists.map(checkOneList))
        .then(function (results) {
          var missing = results.filter(function (r) { return !r.ok; });
          return {
            mode: 'sharepoint',
            site: site,
            lists: results,
            ok: missing.length === 0,
            missingCount: missing.length
          };
        });
    });
  }

  function loadData() {
    var map = ensureMapsConfigured();
    var names = Object.keys(map).filter(function (k) { return k !== 'system_state'; });
    var out = {
      schema_version: 2,
      revision: 0,
      saved_ts: null,
      saved_by: null
    };
    return Promise.all(names.map(function (name) {
      var conf = map[name];
      return fetchAllItemsByTitle(conf.list).then(function (rows) {
        out[name] = rows.map(conf.fromItem);
      });
    })).then(function () {
      return fetchAllItemsByTitle(map.system_state.list).then(function (rows) {
        var stateRows = rows.map(map.system_state.fromItem);
        var rev = stateRows.filter(function (x) { return x.state_key === 'abf_revision'; })[0];
        var savedTs = stateRows.filter(function (x) { return x.state_key === 'abf_saved_ts'; })[0];
        var savedBy = stateRows.filter(function (x) { return x.state_key === 'abf_saved_by'; })[0];
        out.revision = rev ? parseJson(rev.state_value_json, 0) : 0;
        out.saved_ts = savedTs ? parseJson(savedTs.state_value_json, null) : null;
        out.saved_by = savedBy ? parseJson(savedBy.state_value_json, null) : null;
        return out;
      });
    });
  }

  function saveData(data) {
    if (!data || typeof data !== 'object') {
      return Promise.reject(SpRepoError('saveData requires a full data object.', 'invalid_data'));
    }
    var map = ensureMapsConfigured();
    var collectionOrder = [
      'users', 'settings', 'lifetime_profiles', 'abf_grades', 'projects', 'buildups', 'locations',
      'roll_pairs', 'rolls', 'condition_periods', 'substrate_lots', 'usage_runs',
      'length_measurements', 'pet2edge_values', 'audit_log', 'legacy_id_map'
    ];

    return getDigest().then(function (digest) {
      var chain = Promise.resolve();
      collectionOrder.forEach(function (name) {
        var conf = map[name];
        var rows = Array.isArray(data[name]) ? data[name] : [];
        rows.forEach(function (row) {
          chain = chain.then(function () {
            var item = conf.toItem(row);
            var keyValue = item[conf.key];
            if (keyValue === undefined || keyValue === null || keyValue === '') {
              throw SpRepoError('Missing key "' + conf.key + '" in collection "' + name + '".', 'missing_key');
            }
            return upsertByKey(conf.list, conf.key, keyValue, item, digest);
          });
        });
      });

      chain = chain.then(function () {
        var systemRows = [
          { state_key: 'abf_revision', state_value_json: safeJson(data.revision || 0), version: 1, updated_ts: new Date().toISOString() },
          { state_key: 'abf_saved_ts', state_value_json: safeJson(data.saved_ts || null), version: 1, updated_ts: new Date().toISOString() },
          { state_key: 'abf_saved_by', state_value_json: safeJson(data.saved_by || null), version: 1, updated_ts: new Date().toISOString() }
        ];
        systemRows.forEach(function (row) {
          chain = chain.then(function () {
            var item = map.system_state.toItem(row);
            return upsertByKey(map.system_state.list, map.system_state.key, item[map.system_state.key], item, digest);
          });
        });
        return chain;
      });

      return chain.then(function () {
        return {
          ok: true,
          revision: data.revision || 0,
          saved_ts: data.saved_ts || null,
          saved_by: data.saved_by || null
        };
      });
    });
  }

  function checkConflict(expectedRevision) {
    var map = ensureMapsConfigured();
    return fetchAllItemsByTitle(map.system_state.list).then(function (rows) {
      var stateRows = rows.map(map.system_state.fromItem);
      var rev = stateRows.filter(function (x) { return x.state_key === 'abf_revision'; })[0];
      var actual = rev ? parseJson(rev.state_value_json, 0) : 0;
      return {
        hasConflict: typeof expectedRevision === 'number' && actual > expectedRevision,
        expectedRevision: expectedRevision,
        actualRevision: actual
      };
    });
  }

  return {
    loadData: loadData,
    saveData: saveData,
    checkConflict: checkConflict,
    listMetadata: listMetadata
  };
})();

