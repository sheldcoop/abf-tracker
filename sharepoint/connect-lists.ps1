# Connects the ABF SharePoint lists to the Power Apps code app (run in the react-app folder).
#
#   cd react-app
#   ..\sharepoint\connect-lists.ps1                 # 18 lists (VITE_DATA_BACKEND=sharepoint)
#   ..\sharepoint\connect-lists.ps1 -Mode json      # only ABF_Document (VITE_DATA_BACKEND=sharepoint-json)
#
# Needs: pac CLI signed in to the right environment (pac auth list), and `pac code init` done once.
param(
  [string]$Site = "https://ats.sharepoint.com/sites/ABF-Tracker",
  [ValidateSet("lists", "json")] [string]$Mode = "lists"
)
$ErrorActionPreference = "Stop"

$lists = if ($Mode -eq "json") { @("ABF_Document") } else { @(
  "ABF_Users", "ABF_Settings", "ABF_LifetimeProfiles", "ABF_Grades", "ABF_Projects", "ABF_Buildups",
  "ABF_Locations", "ABF_LotFields", "ABF_RollPairs", "ABF_Rolls", "ABF_ConditionPeriods", "ABF_SubstrateLots",
  "ABF_UsageRuns", "ABF_LengthMeasurements", "ABF_Pet2EdgeValues", "ABF_AuditLog", "ABF_LegacyIdMap", "ABF_SystemState"
) }

if (-not (Test-Path "power.config.json")) { throw "Run this in the react-app folder (power.config.json not found)." }

$failed = @()
foreach ($list in $lists) {
  Write-Host "Connecting $list ..." -ForegroundColor Cyan
  pac code add-data-source -a sharepointonline -t $list -d $Site
  if ($LASTEXITCODE -ne 0) { $failed += $list }
}

Write-Host ""
if ($failed.Count) {
  Write-Host "Not connected: $($failed -join ', ')" -ForegroundColor Red
  Write-Host "Check the list exists on the site and you can open it, then run this script again."
  exit 1
}
Write-Host "All $($lists.Count) list(s) connected." -ForegroundColor Green
Write-Host "Data source names the app will look for (lower case):"
Select-String -Path ".power/schemas/appschemas/dataSourcesInfo.ts" -Pattern '^\s*"(abf_[a-z0-9_]+)"' | ForEach-Object { "  " + $_.Matches[0].Groups[1].Value }
Write-Host "Next: npm run build, then pac code push."
