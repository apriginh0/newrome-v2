import { contextBridge } from "electron";

contextBridge.exposeInMainWorld("newromeDesktop", {
  platform: process.platform,
});
