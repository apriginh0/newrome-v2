import { contextBridge, ipcRenderer } from "electron";

contextBridge.exposeInMainWorld("newromeDesktop", {
  platform: process.platform,
  getServerConfig: () => ipcRenderer.invoke("newrome:get-server-config"),
  getTrayStatus: () => ipcRenderer.invoke("newrome:get-tray-status"),
});
