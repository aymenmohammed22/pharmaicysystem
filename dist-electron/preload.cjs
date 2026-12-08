// electron/preload.ts
var import_electron = require("electron");
import_electron.contextBridge.exposeInMainWorld("electronAPI", {
  getAppVersion: () => import_electron.ipcRenderer.invoke("get-app-version"),
  platform: process.platform,
  showNotification: (title, body) => import_electron.ipcRenderer.invoke("show-notification", { title, body })
});
