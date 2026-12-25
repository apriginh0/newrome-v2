import { contextBridge, ipcRenderer } from "electron";

contextBridge.exposeInMainWorld("newromeDesktop", {
  platform: process.platform,
  getServerConfig: () => ipcRenderer.invoke("newrome:get-server-config"),
  getTrayStatus: () => ipcRenderer.invoke("newrome:get-tray-status"),
  setLanMode: (enabled: boolean) => ipcRenderer.invoke("newrome:set-lan-mode", enabled),
  onWindowHidden: (callback: () => void) => {
    const listener = () => callback();
    ipcRenderer.on("newrome:window-hidden", listener);
    return () => ipcRenderer.removeListener("newrome:window-hidden", listener);
  },
});
