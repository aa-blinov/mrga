import { contextBridge, ipcRenderer } from 'electron'
import {
  IPC,
  type MrgaBridge,
  type ShellCommand,
  type ShellStateSnapshot,
  type TranslationProgressEvent
} from '../shared/ipc'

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
  navigateQuery: (query, subreddit) => ipcRenderer.invoke(IPC.NAVIGATE_QUERY, query, subreddit),
  navigateUser: (username, tab) => ipcRenderer.invoke(IPC.NAVIGATE_USER, username, tab),
  setUserTab: (tab) => ipcRenderer.invoke(IPC.SET_USER_TAB, tab),
  setSort: (sort) => ipcRenderer.invoke(IPC.SET_SORT, sort),
  setTimeRange: (range) => ipcRenderer.invoke(IPC.SET_TIME_RANGE, range),
  setFlairFilter: (flair) => ipcRenderer.invoke(IPC.SET_FLAIR_FILTER, flair),
  openThread: (url, title) => ipcRenderer.invoke(IPC.OPEN_THREAD, url, title),
  closeThread: () => ipcRenderer.invoke(IPC.CLOSE_THREAD),
  retryThread: () => ipcRenderer.invoke(IPC.RETRY_THREAD),
  openExternal: (url) => ipcRenderer.invoke(IPC.OPEN_EXTERNAL, url),
  openModern: (url) => ipcRenderer.invoke(IPC.OPEN_MODERN, url),
  closeModern: () => ipcRenderer.invoke(IPC.CLOSE_MODERN),
  openSignIn: () => ipcRenderer.invoke(IPC.OPEN_SIGN_IN),
  signOut: () => ipcRenderer.invoke(IPC.SIGN_OUT),
  updateSettings: (partial) => ipcRenderer.invoke(IPC.UPDATE_SETTINGS, partial),
  exportSettings: () => ipcRenderer.invoke(IPC.EXPORT_SETTINGS),
  importSettings: () => ipcRenderer.invoke(IPC.IMPORT_SETTINGS),
  translateText: (text, target) => ipcRenderer.invoke(IPC.TRANSLATE_TEXT, text, target),
  onTranslationProgress: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, progress: TranslationProgressEvent) => {
      callback(progress)
    }
    ipcRenderer.on(IPC.TRANSLATION_PROGRESS, listener)
    return () => ipcRenderer.removeListener(IPC.TRANSLATION_PROGRESS, listener)
  },
  getTranslationCache: () => ipcRenderer.invoke(IPC.GET_TRANSLATION_CACHE),
  clearTranslationCache: () => ipcRenderer.invoke(IPC.CLEAR_TRANSLATION_CACHE),
  getSavedIndex: () => ipcRenderer.invoke(IPC.GET_SAVED_INDEX),
  mergeSavedPage: (items, after, mode) =>
    ipcRenderer.invoke(IPC.MERGE_SAVED_PAGE, items, after, mode),
  upsertSavedPost: (post) => ipcRenderer.invoke(IPC.UPSERT_SAVED_POST, post),
  removeSavedPost: (postId) => ipcRenderer.invoke(IPC.REMOVE_SAVED_POST, postId),
  toggleFavorite: (subreddit) => ipcRenderer.invoke(IPC.TOGGLE_FAVORITE, subreddit),
  toggleFocusMode: () => ipcRenderer.invoke(IPC.TOGGLE_FOCUS_MODE),
  setOverlayOpen: (open) => ipcRenderer.invoke(IPC.SET_OVERLAY_OPEN, open),
  refreshFeed: () => ipcRenderer.invoke(IPC.REFRESH_FEED),
  fetchFeed: (params) => ipcRenderer.invoke(IPC.FETCH_FEED, params),
  fetchThread: (permalink, sort, background) =>
    ipcRenderer.invoke(IPC.FETCH_THREAD, permalink, sort, background),
  fetchMoreComments: (linkFullname, children, sort, parentFullname, depth) =>
    ipcRenderer.invoke(IPC.FETCH_MORE_COMMENTS, linkFullname, children, sort, parentFullname, depth),
  fetchUserProfile: (username, tab, after) =>
    ipcRenderer.invoke(IPC.FETCH_USER_PROFILE, username, tab, after),
  fetchSubredditAbout: (subreddit) => ipcRenderer.invoke(IPC.FETCH_SUBREDDIT_ABOUT, subreddit),
  vote: (fullname, dir) => ipcRenderer.invoke(IPC.VOTE, fullname, dir),
  save: (fullname, saved) => ipcRenderer.invoke(IPC.SAVE, fullname, saved),
  hidePost: (fullname, hide) => ipcRenderer.invoke(IPC.HIDE_POST, fullname, hide),
  submitComment: (parentFullname, text) =>
    ipcRenderer.invoke(IPC.SUBMIT_COMMENT, parentFullname, text),
  editComment: (fullname, text) => ipcRenderer.invoke(IPC.EDIT_COMMENT, fullname, text),
  deleteThing: (fullname) => ipcRenderer.invoke(IPC.DELETE_THING, fullname),
  submitPost: (params) => ipcRenderer.invoke(IPC.SUBMIT_POST, params),
  saveMedia: (params) => ipcRenderer.invoke(IPC.SAVE_MEDIA, params),
  copyImage: (url) => ipcRenderer.invoke(IPC.COPY_IMAGE, url),
  checkUpdates: (force) => ipcRenderer.invoke(IPC.CHECK_UPDATES, force),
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
