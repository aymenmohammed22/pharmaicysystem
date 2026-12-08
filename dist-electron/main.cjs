var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));

// electron/main.ts
var import_electron = require("electron");
var import_node_fs = __toESM(require("node:fs"), 1);
var import_node_path = __toESM(require("node:path"), 1);
var import_node_url = require("node:url");
var import_node_child_process = require("node:child_process");
var import_node_http = __toESM(require("node:http"), 1);
var import_meta = {};
var ELECTRON_DIR = typeof __dirname !== "undefined" ? __dirname : import_node_path.default.dirname((0, import_node_url.fileURLToPath)(import_meta.url));
var mainWindow = null;
var splashWindow = null;
var serverProcess = null;
var SERVER_PORT = Number(process.env.OMNI_DESKTOP_PORT) || 3399;
var gotTheLock = import_electron.app.requestSingleInstanceLock();
if (!gotTheLock) {
  import_electron.app.quit();
} else {
  import_electron.app.on("second-instance", () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });
}
function checkServerHealth(port) {
  return new Promise((resolve) => {
    const req = import_node_http.default.get(`http://localhost:${port}/api/bootstrap`, (res) => {
      resolve(res.statusCode === 200 || res.statusCode === 401);
    });
    req.on("error", () => resolve(false));
    req.setTimeout(1e3, () => {
      req.destroy();
      resolve(false);
    });
  });
}
async function waitForServer(port, maxAttempts = 35) {
  for (let i = 0; i < maxAttempts; i++) {
    const ok = await checkServerHealth(port);
    if (ok) return true;
    await new Promise((r) => setTimeout(r, 600));
  }
  return false;
}
function startLocalServer() {
  const userDataPath = import_electron.app.getPath("userData");
  const appPath = import_electron.app.getAppPath();
  const unpackedAppPath = appPath.replace("app.asar", "app.asar.unpacked");
  const unpackedServerCjs = import_node_path.default.join(unpackedAppPath, "dist-electron", "server.cjs");
  const bundledServerCjs = import_node_path.default.join(appPath, "dist-electron", "server.cjs");
  const tsServerEntry = import_node_path.default.join(appPath, "server.ts");
  const commonEnv = {
    ...process.env,
    PORT: String(SERVER_PORT),
    NODE_ENV: "production",
    OMNI_APP_ROOT: appPath,
    OMNI_USER_DATA_DIR: userDataPath
  };
  if (import_electron.app.isPackaged || import_node_fs.default.existsSync(unpackedServerCjs) || import_node_fs.default.existsSync(bundledServerCjs)) {
    const entry = import_node_fs.default.existsSync(unpackedServerCjs) ? unpackedServerCjs : bundledServerCjs;
    serverProcess = (0, import_node_child_process.spawn)(process.execPath, [entry], {
      env: {
        ...commonEnv,
        ELECTRON_RUN_AS_NODE: "1"
      },
      stdio: "inherit"
    });
  } else {
    const tsxBin = import_node_path.default.join(
      appPath,
      "node_modules",
      ".bin",
      process.platform === "win32" ? "tsx.cmd" : "tsx"
    );
    serverProcess = (0, import_node_child_process.spawn)(tsxBin, [tsServerEntry], {
      env: commonEnv,
      stdio: "inherit",
      shell: process.platform === "win32"
    });
  }
  serverProcess.on("error", (err) => {
    console.error("Failed to start local Express server process:", err);
  });
}
function createSplashWindow() {
  splashWindow = new import_electron.BrowserWindow({
    width: 480,
    height: 300,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true
    }
  });
  splashWindow.loadURL(`data:text/html;charset=utf-8,
    <html>
      <body style="margin:0; font-family:system-ui, sans-serif; background:linear-gradient(135deg, %23071D3B, %230B4F9C); color:white; display:flex; flex-direction:column; align-items:center; justify-content:center; height:100vh; border-radius:16px; border:2px solid %23F97316;">
        <h2 style="margin:0 0 6px; font-size:22px; font-weight:900;">Omni Pharmacy System</h2>
        <p style="margin:0 0 16px; font-size:13px; color:%23BAE6FD;">\u0625\u062A\u0642\u0627\u0646 \u0633\u0648\u0641\u062A \xB7 itQAN Soft</p>
        <div style="font-size:13px; font-weight:bold; background:rgba(255,255,255,0.18); padding:8px 18px; border-radius:8px; border:1px solid rgba(255,255,255,0.3);">\u062C\u0627\u0631\u064A \u062A\u0647\u064A\u0626\u0629 \u0642\u0627\u0639\u062F\u0629 \u0627\u0644\u0628\u064A\u0627\u0646\u0627\u062A \u0627\u0644\u0645\u062D\u0644\u064A\u0629 \u0648\u0627\u0644\u062E\u0627\u062F\u0645 \u0627\u0644\u0622\u0645\u0646...</div>
      </body>
    </html>
  `);
}
async function createWindow() {
  createSplashWindow();
  startLocalServer();
  const serverReady = await waitForServer(SERVER_PORT);
  if (!serverReady) {
    if (splashWindow) {
      splashWindow.close();
      splashWindow = null;
    }
    import_electron.dialog.showErrorBox(
      "\u062E\u0637\u0623 \u0641\u064A \u062A\u0634\u063A\u064A\u0644 \u0627\u0644\u062E\u0627\u062F\u0645 \u0627\u0644\u0645\u062D\u0644\u064A",
      "\u062A\u0639\u0630\u0631 \u0628\u062F\u0621 \u062E\u0627\u062F\u0645 \u0627\u0644\u0646\u0638\u0627\u0645 \u0627\u0644\u0645\u062D\u0644\u064A \u0636\u0645\u0646 \u0627\u0644\u0648\u0642\u062A \u0627\u0644\u0645\u062E\u0635\u0635. \u064A\u0631\u062C\u0649 \u0625\u0639\u0627\u062F\u0629 \u062A\u0634\u063A\u064A\u0644 \u0627\u0644\u062A\u0637\u0628\u064A\u0642."
    );
    import_electron.app.quit();
    return;
  }
  const preloadCjs = import_node_path.default.join(ELECTRON_DIR, "preload.cjs");
  const preloadJs = import_node_path.default.join(ELECTRON_DIR, "preload.js");
  const preloadPath = import_node_fs.default.existsSync(preloadCjs) ? preloadCjs : preloadJs;
  mainWindow = new import_electron.BrowserWindow({
    width: 1366,
    height: 768,
    minWidth: 1024,
    minHeight: 680,
    show: false,
    autoHideMenuBar: true,
    backgroundColor: "#0F1F38",
    webPreferences: {
      preload: preloadPath,
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true
    }
  });
  mainWindow.loadURL(`http://localhost:${SERVER_PORT}`);
  mainWindow.once("ready-to-show", () => {
    if (splashWindow) {
      splashWindow.close();
      splashWindow = null;
    }
    mainWindow?.show();
  });
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith("http:") || url.startsWith("https:")) {
      import_electron.shell.openExternal(url);
    }
    return { action: "deny" };
  });
  mainWindow.on("closed", () => {
    mainWindow = null;
  });
}
import_electron.app.whenReady().then(createWindow);
import_electron.app.on("window-all-closed", () => {
  if (serverProcess) {
    serverProcess.kill();
    serverProcess = null;
  }
  if (process.platform !== "darwin") {
    import_electron.app.quit();
  }
});
import_electron.app.on("will-quit", () => {
  if (serverProcess) {
    serverProcess.kill();
    serverProcess = null;
  }
});
import_electron.ipcMain.handle("get-app-version", () => import_electron.app.getVersion());
import_electron.ipcMain.handle("show-notification", (_evt, { title, body }) => {
  return true;
});
