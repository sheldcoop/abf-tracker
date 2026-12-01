const path = require("node:path");
const fs = require("node:fs");
const webpack = require("webpack");
const dotenv = require("dotenv");
const HtmlWebpackPlugin = require("html-webpack-plugin");
const CopyWebpackPlugin = require("copy-webpack-plugin");

// Load .env then .env.local (later files win); expose only VITE_* keys to the app.
function loadEnv() {
  const env = {};
  for (const file of [".env", ".env.local"]) {
    const full = path.resolve(__dirname, file);
    if (fs.existsSync(full)) Object.assign(env, dotenv.parse(fs.readFileSync(full)));
  }
  for (const [key, value] of Object.entries(process.env)) if (key.startsWith("VITE_")) env[key] = value;
  return Object.fromEntries(Object.entries(env).filter(([key]) => key.startsWith("VITE_")));
}

module.exports = {
  entry: path.resolve(__dirname, "src/main.tsx"),
  output: {
    path: path.resolve(__dirname, "dist-webpack"),
    filename: "assets/[name].[contenthash].js",
    clean: true,
    publicPath: "auto",
  },
  resolve: {
    extensions: [".tsx", ".ts", ".jsx", ".js"],
    extensionAlias: { ".js": [".ts", ".js"] },
  },
  module: {
    rules: [
      {
        test: /\.[jt]sx?$/,
        exclude: /node_modules/,
        use: {
          loader: "babel-loader",
          options: {
            presets: [
              ["@babel/preset-env", { targets: "defaults, not IE 11", bugfixes: true }],
              ["@babel/preset-react", { runtime: "automatic" }],
              "@babel/preset-typescript",
            ],
          },
        },
      },
      {
        test: /\.css$/i,
        use: ["style-loader", "css-loader"],
      },
    ],
  },
  plugins: [
    new webpack.DefinePlugin({ "import.meta.env": JSON.stringify(loadEnv()) }),
    new CopyWebpackPlugin({ patterns: [{ from: path.resolve(__dirname, "public"), to: "." }] }),
    new HtmlWebpackPlugin({
      template: path.resolve(__dirname, "webpack.index.html"),
    }),
  ],
  devtool: "source-map",
  devServer: {
    host: "127.0.0.1",
    port: 5174,
    open: false,
    hot: true,
    historyApiFallback: true,
    static: { directory: path.resolve(__dirname, "public") },
    client: {
      logging: "info",
    },
  },
  performance: {
    hints: false,
  },
};
