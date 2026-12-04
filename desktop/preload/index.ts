import { contextBridge, ipcRenderer } from "electron";
import type { DesktopAPI, TerminalEvent, AgentTask } from "../shared/api";
const api: DesktopAPI = {
  readLinkedImage: (taskID, href, requestAccess) => ipcRenderer.invoke("links:image", taskID, href, requestAccess),
  readLinkedDocument: (taskID, href) => ipcRenderer.invoke("links:document", taskID, href),
  openExternalLink: (url) => ipcRenderer.invoke("links:open", url),
  copyText: (text) => ipcRenderer.invoke("clipboard:write-text", text),
  setAutoMemory: (id, enabled) =>
    ipcRenderer.invoke("context:auto-memory", id, enabled),
  openMemoryFolder: (id) => ipcRenderer.invoke("context:open-folder", id),
  contextState: (id) => ipcRenderer.invoke("context:state", id),
  saveMemory: (id, input) =>
    ipcRenderer.invoke("context:save-memory", id, input),
  deleteMemory: (id, noteID, revision) =>
    ipcRenderer.invoke("context:delete-memory", id, noteID, revision),
  saveHandoff: (id, input) =>
    ipcRenderer.invoke("context:save-handoff", id, input),
  extensionRepo: (folder) => ipcRenderer.invoke("extensions:repo", folder),
  saveExtensions: (value, revision) =>
    ipcRenderer.invoke("extensions:save", value, revision),
  importSkill: (revision, source) =>
    ipcRenderer.invoke("extensions:import", revision, source),
  figmaStatus: () => ipcRenderer.invoke("extensions:figma-status"),
  connectFigma: () => ipcRenderer.invoke("extensions:figma-connect"),
  browserAvailable: () => ipcRenderer.invoke("extensions:browser"),
  connectGithub: (login) => ipcRenderer.invoke("extensions:connect", login),
  githubIdentity: () => ipcRenderer.invoke("extensions:identity"),
  accountStatus: (refresh) => ipcRenderer.invoke("account:status", refresh),
  accountLogin: () => ipcRenderer.invoke("account:login"),
  accountPoll: () => ipcRenderer.invoke("account:poll"),
  accountLogout: () => ipcRenderer.invoke("account:logout"),
  accountDevices: () => ipcRenderer.invoke("account:devices"),
  revokeDevice: (id) => ipcRenderer.invoke("account:revoke", id),
  setDefaultModel: (id) => ipcRenderer.invoke("account:default-model", id),
  reorderGroups: (ids) => ipcRenderer.invoke("account:reorder-groups", ids),
  onAccountChange: (listener) => {
    const handler = () => listener();
    ipcRenderer.on("account:changed", handler);
    return () => {
      ipcRenderer.removeListener("account:changed", handler);
    };
  },

  models: () => ipcRenderer.invoke("composer:models"),
  saveModel: (profile) => ipcRenderer.invoke("composer:save-model", profile),
  deleteModel: (id) => ipcRenderer.invoke("composer:delete-model", id),
  testModel: (id) => ipcRenderer.invoke("composer:test-model", id),
  copilotModels: () => ipcRenderer.invoke("composer:copilot-models"),
  pickAttachments: () => ipcRenderer.invoke("composer:pick"),
  imagePreview: (id) => ipcRenderer.invoke("composer:image-preview", id),
  uploadAttachment: (name, bytes) =>
    ipcRenderer.invoke("composer:upload", name, bytes),
  openReviewRepository: () => ipcRenderer.invoke("review:open"),
  searchHistory: (root, query, cursor, options) =>
    ipcRenderer.invoke("review:search", root, query, cursor, options),
  fetchRemotes: (root) => ipcRenderer.invoke("review:fetch", root),
  reviewStatus: (root) => ipcRenderer.invoke("review:status", root),
  reviewHistory: (root, limit, options) =>
    ipcRenderer.invoke("review:history", root, limit, options),
  reviewPatch: (root, head, base) =>
    ipcRenderer.invoke("review:patch", root, head, base),
  reviewDiff: (root, file, side) =>
    ipcRenderer.invoke("review:diff", root, file, side),
  createGroup: (name, conversationID) =>
    ipcRenderer.invoke("groups:create", name, conversationID),
  updateGroup: (id, patch) => ipcRenderer.invoke("groups:update", id, patch),
  deleteGroup: (id) => ipcRenderer.invoke("groups:delete", id),
  setPermissionMode: (id, mode) =>
    ipcRenderer.invoke("conversations:permission-mode", id, mode),
  addConversationFolders: (id, mode) =>
    ipcRenderer.invoke("conversations:add-folders", id, mode),
  revokeConversationFolder: (id, root) =>
    ipcRenderer.invoke("conversations:revoke-folder", id, root),
  conversations: (drafts) => ipcRenderer.invoke("conversations:list", drafts),
  forkConversation: (taskID) =>
    ipcRenderer.invoke("conversations:fork", taskID),
  createConversation: () => ipcRenderer.invoke("conversations:create"),
  updateConversation: (id, patch) =>
    ipcRenderer.invoke("conversations:update", id, patch),
  selectConversation: (id) => ipcRenderer.invoke("conversations:select", id),
  deleteConversation: (id) => ipcRenderer.invoke("conversations:delete", id),
  platform: process.platform,
  showApplicationMenu: () => ipcRenderer.invoke("window:menu"),
  selectDirectory: (root) => ipcRenderer.invoke("workspace:select", root),
  tasks: () => ipcRenderer.invoke("agent:tasks"),
  answerQuestions: (task, question, answers) =>
    ipcRenderer.invoke("agent:answer-questions", task, question, answers),
  startTask: (id, text, acceptance, options) =>
    ipcRenderer.invoke("agent:start", id, text, acceptance, options),
  steerTask: (id, text, attachmentIDs) =>
    ipcRenderer.invoke("agent:steer", id, text, attachmentIDs),
  cancelTask: (id) => ipcRenderer.invoke("agent:cancel", id),
  replyPermission: (task, id, allow) =>
    ipcRenderer.invoke("agent:permission", task, id, allow),
  onTask: (listener) => {
    const handler = (_event: Electron.IpcRendererEvent, task: AgentTask) =>
      listener(task);
    ipcRenderer.on("agent:task", handler);
    return () => ipcRenderer.removeListener("agent:task", handler);
  },
  restore: () => ipcRenderer.invoke("workspace:restore"),
  openRepository: () => ipcRenderer.invoke("workspace:open"),
  status: () => ipcRenderer.invoke("workspace:status"),
  list: (path) => ipcRenderer.invoke("workspace:list", path),
  read: (path) => ipcRenderer.invoke("workspace:read", path),
  save: (document) => ipcRenderer.invoke("workspace:save", document),
  diff: (path, side) => ipcRenderer.invoke("workspace:diff", path, side),
  confirmDiscard: () => ipcRenderer.invoke("editor:discard"),
  setDirty: (dirty) => ipcRenderer.send("editor:dirty", dirty),
  startTerminal: (root) => ipcRenderer.invoke("terminal:start", root),
  stopReviewTerminal: (root) => ipcRenderer.send("terminal:stop", root),
  terminalInput: (data, root) => ipcRenderer.send("terminal:input", data, root),
  terminalResize: (cols, rows, root) =>
    ipcRenderer.send("terminal:resize", cols, rows, root),
  onTerminal: (listener, root = "") => {
    const handler = (_event: Electron.IpcRendererEvent, data: TerminalEvent, key: string) => {
      if (key === root) listener(data);
    };
    ipcRenderer.on("terminal:event", handler);
    return () => {
      ipcRenderer.removeListener("terminal:event", handler);
    };
  },
  onSave: (listener) => {
    ipcRenderer.on("editor:save", listener);
    return () => {
      ipcRenderer.removeListener("editor:save", listener);
    };
  },
};
contextBridge.exposeInMainWorld("anvil", api);

for (const kind of ["error", "unhandledrejection"]) window.addEventListener(kind, () => ipcRenderer.send("diagnostics:renderer", kind));
