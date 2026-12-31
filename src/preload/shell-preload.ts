import { contextBridge, ipcRenderer } from 'electron'
import { IPC, type MrgaBridge, type ShellCommand, type ShellStateSnapshot } from '../shared/ipc'

const bridge: MrgaBridge = {
  getState: () => ipcRenderer.invoke(IPC.GET_STATE),
  onStateUpdated: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, snapshot: ShellStateSnapshot) => {
      callback(snapshot)
    }
    ipcRenderer.on(IPC.STATE_UPDATED, listener)
    return () => ipcRenderer.removeListener(IPC.STATE_UPDATED, listener)
  },
  onShellCommand: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, command: ShellCommand) => {
      callback(command)
    }
    ipcRenderer.on(IPC.SHELL_COMMAND, listener)
    return () => ipcRenderer.removeListener(IPC.SHELL_COMMAND, listener)
  },
  navigateSection: (section) => ipcRenderer.invoke(IPC.NAVIGATE_SECTION, section),
  navigateSubreddit: (subreddit) => ipcRenderer.invoke(IPC.NAVIGATE_SUBREDDIT, subreddit),
  navigateCustomFeed: (feed) => ipcRenderer.invoke(IPC.NAVIGATE_CUSTOM_FEED, feed),
  navigateQuery: (query) => ipcRenderer.invoke(IPC.NAVIGATE_QUERY, query),
  setSort: (sort) => ipcRenderer.invoke(IPC.SET_SORT, sort),
  openThread: (url, title) => ipcRenderer.invoke(IPC.OPEN_THREAD, url, title),
  closeThread: () => ipcRenderer.invoke(IPC.CLOSE_THREAD),
  retryThread: () => ipcRenderer.invoke(IPC.RETRY_THREAD),
  openExternal: (url) => ipcRenderer.invoke(IPC.OPEN_EXTERNAL, url),
  openModern: (url) => ipcRenderer.invoke(IPC.OPEN_MODERN, url),
  closeModern: () => ipcRenderer.invoke(IPC.CLOSE_MODERN),
  openSignIn: () => ipcRenderer.invoke(IPC.OPEN_SIGN_IN),
  updateSettings: (partial) => ipcRenderer.invoke(IPC.UPDATE_SETTINGS, partial),
  toggleFavorite: (subreddit) => ipcRenderer.invoke(IPC.TOGGLE_FAVORITE, subreddit),
  toggleFocusMode: () => ipcRenderer.invoke(IPC.TOGGLE_FOCUS_MODE),
  setOverlayOpen: (open) => ipcRenderer.invoke(IPC.SET_OVERLAY_OPEN, open),
  refreshFeed: () => ipcRenderer.invoke(IPC.REFRESH_FEED),
  fetchFeed: (params) => ipcRenderer.invoke(IPC.FETCH_FEED, params),
  fetchThread: (permalink, sort) => ipcRenderer.invoke(IPC.FETCH_THREAD, permalink, sort),
  vote: (fullname, dir) => ipcRenderer.invoke(IPC.VOTE, fullname, dir),
  save: (fullname, saved) => ipcRenderer.invoke(IPC.SAVE, fullname, saved),
  submitComment: (parentFullname, text) =>
    ipcRenderer.invoke(IPC.SUBMIT_COMMENT, parentFullname, text),
  resolveRedgifs: (slug) => ipcRenderer.invoke(IPC.RESOLVE_REDGIFS, slug),
  createCustomFeed: (displayName, subreddits) =>
    ipcRenderer.invoke(IPC.CREATE_CUSTOM_FEED, displayName, subreddits),
  updateCustomFeed: (path, displayName, subreddits) =>
    ipcRenderer.invoke(IPC.UPDATE_CUSTOM_FEED, path, displayName, subreddits),
  addSubredditToCustomFeed: (path, subreddit) =>
    ipcRenderer.invoke(IPC.ADD_CUSTOM_FEED_SUBREDDIT, path, subreddit),
  removeSubredditFromCustomFeed: (path, subreddit) =>
    ipcRenderer.invoke(IPC.REMOVE_CUSTOM_FEED_SUBREDDIT, path, subreddit),
  deleteCustomFeed: (path) => ipcRenderer.invoke(IPC.DELETE_CUSTOM_FEED, path),
  setSubscription: (subreddit, subscribe) =>
    ipcRenderer.invoke(IPC.SET_SUBSCRIPTION, subreddit, subscribe),
  searchSubreddits: (query) => ipcRenderer.invoke(IPC.SEARCH_SUBREDDITS, query),
  markInboxRead: (fullnames) => ipcRenderer.invoke(IPC.MARK_INBOX_READ, fullnames),
  markAllInboxRead: (fullnames) => ipcRenderer.invoke(IPC.MARK_ALL_INBOX_READ, fullnames)
}

contextBridge.exposeInMainWorld('mrga', bridge)
