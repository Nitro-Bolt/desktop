import React from 'react';
import {connect} from 'react-redux';
import PropTypes from 'prop-types';
import {
  openLoadingProject,
  closeLoadingProject,
  openInvalidProjectModal
} from 'scratch-gui/src/reducers/modals';
import {closeFileMenu} from 'scratch-gui/src/reducers/menus';
import {
  requestProjectUpload,
  LoadingState,
  setProjectId,
  defaultProjectId,
  onFetchedProjectData,
  onLoadedProject,
  requestNewProject
} from 'scratch-gui/src/reducers/project-state';
import {
  setFileHandle,
  setGitProjectPath,
  setUsername,
  setProjectError
} from 'scratch-gui/src/reducers/tw';
import {
  markGitProjectLoaded,
  pauseGitProjectSync,
  requestGitProjectSync,
  resumeGitProjectSync
} from 'scratch-gui/src/containers/nb-git-project-manager.jsx';
import {WrappedFileHandle} from './filesystem-api.js';
import {setStrings} from '../prompt/prompt.js';

let mountedOnce = false;

/**
 * @param {string} filename
 * @returns {string}
 */
const getDefaultProjectTitle = (filename) => {
  const match = filename.match(/([^/\\]+)\.sb[2|3]?$/);
  if (!match) return filename;
  return match[1];
};

const handleClickAddonSettings = (search) => {
  EditorPreload.openAddonSettings(typeof search === 'string' ? search : null);
};

const handleClickNewWindow = () => {
  EditorPreload.openNewWindow();
};

const handleClickPackager = () => {
  EditorPreload.openPackager();
};

const handleClickDesktopSettings = () => {
  EditorPreload.openDesktopSettings();
};

const handleClickPrivacy = () => {
  EditorPreload.openPrivacy();
};

const handleClickAbout = () => {
  EditorPreload.openAbout();
};

const handleClickDocumentation = () => {
  window.open('https://docs.nitrobolt.org/');
};

const handleClickSourceCode = () => {
  window.open('https://github.com/Nitro-Bolt');
};

const securityManager = {
  // Everything not specified here falls back to the scratch-gui security manager

  // Managed by Electron main process:
  canReadClipboard: () => true,
  canNotify: () => true,

  // Does not work in Electron:
  canGeolocate: () => false
};

const USERNAME_KEY = 'tw:username';
const DEFAULT_USERNAME = 'player';

const getNativeTheme = () => {
  const colors = getComputedStyle(document.documentElement);
  const getColor = (property, fallback) => colors.getPropertyValue(property).trim() || fallback;
  return {
    source: getColor('--color-scheme', 'light') === 'dark' ? 'dark' : 'light',
    accent: getColor('--looks-secondary', '#ff5726'),
    accentHover: getColor('--looks-secondary-dark', '#e63e0d'),
    accentTransparent: getColor('--looks-transparent', '#ff5d4d59'),
    accentLightTransparent: getColor('--looks-light-transparent', '#ff5d4d26')
  };
};

const DesktopHOC = function (WrappedComponent) {
  class DesktopComponent extends React.Component {
    constructor (props) {
      super(props);
      this.state = {
        title: ''
      };
      this.handleUpdateProjectTitle = this.handleUpdateProjectTitle.bind(this);
      this.handleInitializeGitProject = this.handleInitializeGitProject.bind(this);
      this.handleOpenGitProject = this.handleOpenGitProject.bind(this);
      this.handleRuntimeDisposed = this.handleRuntimeDisposed.bind(this);
      this.syncNativeTheme = this.syncNativeTheme.bind(this);

      // Changing locale always re-mounts this component
      const stateFromMain = EditorPreload.setLocale(this.props.locale);
      this.messages = stateFromMain.strings;
      setStrings({
        ok: this.messages['prompt.ok'],
        cancel: this.messages['prompt.cancel']
      });

      const storedUsername = localStorage.getItem(USERNAME_KEY);
      if (typeof storedUsername === 'string') {
        this.props.onSetReduxUsername(storedUsername);
      } else {
        this.props.onSetReduxUsername(DEFAULT_USERNAME);
      }
    }
    componentDidMount () {
      this.syncNativeTheme();
      this.themeObserver = new MutationObserver(this.syncNativeTheme);
      this.themeObserver.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ['style']
      });
      EditorPreload.setExportForPackager(() => this.props.vm.saveProjectSb3('arraybuffer')
        .then((buffer) => ({
          name: this.state.title,
          data: buffer
        })));

      this.props.vm.runtime.on('RUNTIME_DISPOSED', this.handleRuntimeDisposed);

      // This component is re-mounted when the locale changes, but we only want to load
      // the initial project once.
      if (mountedOnce) {
        return;
      }
      mountedOnce = true;

      this.props.onLoadingStarted();
      (async () => {
        // Note that 0 is a valid ID and does mean there is a file open
        const id = await EditorPreload.getInitialFile();
        if (id === null) {
          this.props.onHasInitialProject(false, this.props.loadingState);
          this.props.onLoadingCompleted();
          return;
        }

        this.props.onHasInitialProject(true, this.props.loadingState);
        const {name, type, data, projectPath} = await EditorPreload.getFile(id);

        await this.props.vm.loadProject(data);
        this.props.onLoadingCompleted();
        this.props.onLoadedProject(true);

        const title = getDefaultProjectTitle(name);
        if (title) {
          this.setState({
            title
          });
        }

        this.props.onSetFileHandle(type === 'file' && name.endsWith('.sb3') ?
          new WrappedFileHandle(id, name) : null);
        if (type === 'git-project') {
          this.props.onSetGitProjectPath(projectPath);
          markGitProjectLoaded();
        } else {
          this.props.onSetGitProjectPath(null);
        }
      })().catch(error => {
        console.error(error);

        this.props.onShowErrorModal(error);
        this.props.onLoadingCompleted();
        this.props.onLoadedProject(false);
        this.props.onHasInitialProject(false, this.props.loadingState);
        this.props.onRequestNewProject();
      });
    }
    async handleOpenGitProject () {
      const selected = await EditorPreload.showOpenDirectoryPicker();
      if (selected === null) return;
      this.props.onCloseFileMenu();

      // eslint-disable-next-line no-alert
      if (this.props.projectChanged && !window.confirm(this.messages['git.replace-project-confirm'])) {
        return;
      }

      let paused = false;
      let loadingStarted = false;
      try {
        await pauseGitProjectSync();
        paused = true;
        this.props.onLoadingStarted();
        this.props.onHasInitialProject(true, this.props.loadingState);
        loadingStarted = true;
        const status = await window.Git.status(selected.id);
        if (!status.success) throw new Error(status.error || this.messages['git.inspect-folder-error']);
        if (!status.data.isRepository) throw new Error(status.data.error || this.messages['git.not-repository']);
        const repositoryRoot = status.data.repositoryRoot;
        const result = await window.Git.readProject(repositoryRoot);
        if (!result.success) throw new Error(result.error || this.messages['git.open-project-error']);
        this.props.onSetFileHandle(null);
        this.props.onSetGitProjectPath(null);
        this.props.vm.quit();
        await this.props.vm.loadProject(result.data);
        this.props.onLoadingCompleted();
        this.props.onLoadedProject(true);
        this.props.onSetGitProjectPath(repositoryRoot);
        markGitProjectLoaded();

        const repositoryName = status.data.repositoryName || selected.name;
        const title = getDefaultProjectTitle(repositoryName);
        if (title) this.setState({title});
      } catch (error) {
        console.error(error);
        this.props.onShowErrorModal(error);
        if (loadingStarted) {
          this.props.onLoadingCompleted();
          this.props.onLoadedProject(false);
        }
      } finally {
        if (paused) resumeGitProjectSync();
      }
    }
    async handleInitializeGitProject () {
      const selected = await EditorPreload.showOpenDirectoryPicker();
      if (selected === null) return;

      try {
        const status = await window.Git.status(selected.id);
        if (!status.success) throw new Error(status.error || this.messages['git.inspect-folder-error']);
        if (status.data.isRepository) {
          throw new Error(this.messages['git.already-repository']);
        }

        const repositoryPath = selected.id;
        const result = await window.Git.init(
          repositoryPath,
          this.props.preferences['git-default-branch'] || 'master'
        );
        if (!result.success) throw new Error(result.error || this.messages['git.initialize-error']);

        this.props.onSetGitProjectPath(repositoryPath);
        await requestGitProjectSync(repositoryPath);

        const addResult = await window.Git.add(repositoryPath, []);
        if (!addResult.success) throw new Error(addResult.error || this.messages['git.stage-initial-error']);
        const commitResult = await window.Git.commit(repositoryPath, this.messages['git.initial-commit-message']);
        if (!commitResult.success) throw new Error(commitResult.error || this.messages['git.initial-commit-error']);
      } catch (error) {
        console.error(error);
        this.props.onShowErrorModal(error);
      }
    }
    componentDidUpdate (prevProps, prevState) {
      if (this.props.projectChanged !== prevProps.projectChanged) {
        EditorPreload.setChanged(this.props.projectChanged);
      }

      if (this.state.title !== prevState.title) {
        document.title = this.state.title;
      }

      if (this.props.fileHandle !== prevProps.fileHandle) {
        if (this.props.fileHandle) {
          EditorPreload.openedFile(this.props.fileHandle.id);
        } else {
          EditorPreload.closedFile();
        }
      }

      if (this.props.reduxUsername !== prevProps.reduxUsername) {
        localStorage.setItem(USERNAME_KEY, this.props.reduxUsername);
      }

      if (this.props.isFullScreen !== prevProps.isFullScreen) {
        EditorPreload.setIsFullScreen(this.props.isFullScreen);
      }
    }
    componentWillUnmount () {
      this.themeObserver.disconnect();
      this.props.vm.runtime.off('RUNTIME_DISPOSED', this.handleRuntimeDisposed);
    }
    syncNativeTheme () {
      const theme = getNativeTheme();
      const serializedTheme = JSON.stringify(theme);
      if (serializedTheme !== this.lastNativeTheme) {
        this.lastNativeTheme = serializedTheme;
        EditorPreload.setTheme(theme);
      }
    }
    handleRuntimeDisposed () {
      EditorPreload.dropPermissions();
    }
    handleUpdateProjectTitle (newTitle) {
      this.setState({
        title: newTitle
      });
    }
    render() {
      const {
        locale,
        loadingState,
        projectChanged,
        fileHandle,
        reduxUsername,
        onFetchedInitialProjectData,
        onCloseFileMenu,
        onHasInitialProject,
        onLoadedProject,
        onLoadingCompleted,
        onLoadingStarted,
        onRequestNewProject,
        onSetFileHandle,
        onSetGitProjectPath,
        onSetReduxUsername,
        onShowErrorModal,
        vm,
        ...props
      } = this.props;
      return (
        <WrappedComponent
          projectTitle={this.state.title}
          onUpdateProjectTitle={this.handleUpdateProjectTitle}
          onClickAddonSettings={handleClickAddonSettings}
          onClickNewWindow={handleClickNewWindow}
          onClickPackager={handleClickPackager}
          onClickAbout={[
            {
              title: this.messages['in-app-about.desktop-settings'],
              onClick: handleClickDesktopSettings
            },
            {
              title: this.messages['in-app-about.documentation'],
              onClick: handleClickDocumentation
            },
            {
              title: this.messages['in-app-about.privacy'],
              onClick: handleClickPrivacy
            },
            {
              title: this.messages['in-app-about.about'],
              onClick: handleClickAbout
            },
            {
              title: this.messages['in-app-about.source-code'],
              onClick: handleClickSourceCode
            },
          ]}
          onClickDesktopSettings={handleClickDesktopSettings}
          onInitializeGitProject={this.handleInitializeGitProject}
          onStartSelectingGitProject={this.handleOpenGitProject}
          securityManager={securityManager}
          {...props}
        />
      );
    }
  }

  DesktopComponent.propTypes = {
    locale: PropTypes.string.isRequired,
    loadingState: PropTypes.string.isRequired,
    projectChanged: PropTypes.bool.isRequired,
    preferences: PropTypes.object.isRequired,
    fileHandle: PropTypes.shape({
      id: PropTypes.string.isRequired
    }),
    isFullScreen: PropTypes.bool.isRequired,
    reduxUsername: PropTypes.string.isRequired,
    onFetchedInitialProjectData: PropTypes.func.isRequired,
    onCloseFileMenu: PropTypes.func.isRequired,
    onHasInitialProject: PropTypes.func.isRequired,
    onLoadedProject: PropTypes.func.isRequired,
    onLoadingCompleted: PropTypes.func.isRequired,
    onLoadingStarted: PropTypes.func.isRequired,
    onRequestNewProject: PropTypes.func.isRequired,
    onSetFileHandle: PropTypes.func.isRequired,
    onSetGitProjectPath: PropTypes.func.isRequired,
    onSetReduxUsername: PropTypes.func.isRequired,
    onShowErrorModal: PropTypes.func.isRequired,
    vm: PropTypes.shape({
      loadProject: PropTypes.func.isRequired,
      quit: PropTypes.func.isRequired,
      runtime: PropTypes.shape({
        on: PropTypes.func.isRequired,
        off: PropTypes.func.isRequired
      }).isRequired
    }).isRequired
  };

  const mapStateToProps = state => ({
    locale: state.locales.locale,
    loadingState: state.scratchGui.projectState.loadingState,
    isFullScreen: state.scratchGui.mode.isFullScreen,
    projectChanged: state.scratchGui.projectChanged,
    preferences: state.scratchGui.preferences,
    fileHandle: state.scratchGui.tw.fileHandle,
    reduxUsername: state.scratchGui.tw.username,
    vm: state.scratchGui.vm
  });

  const mapDispatchToProps = dispatch => ({
    onCloseFileMenu: () => dispatch(closeFileMenu()),
    onLoadingStarted: () => dispatch(openLoadingProject()),
    onLoadingCompleted: () => dispatch(closeLoadingProject()),
    onHasInitialProject: (hasInitialProject, loadingState) => {
      if (hasInitialProject) {
        return dispatch(requestProjectUpload(loadingState));
      }
      return dispatch(setProjectId(defaultProjectId));
    },
    onFetchedInitialProjectData: (projectData, loadingState) => dispatch(onFetchedProjectData(projectData, loadingState)),
    onLoadedProject: loadSuccess => {
      return dispatch(onLoadedProject(LoadingState.LOADING_VM_FILE_UPLOAD, /* canSave */ false, loadSuccess));
    },
    onRequestNewProject: () => dispatch(requestNewProject(false)),
    onSetFileHandle: fileHandle => dispatch(setFileHandle(fileHandle)),
    onSetGitProjectPath: projectPath => dispatch(setGitProjectPath(projectPath)),
    onSetReduxUsername: username => dispatch(setUsername(username)),
    onShowErrorModal: error => {
      dispatch(setProjectError(error));
      dispatch(openInvalidProjectModal());
    }
  });

  return connect(
    mapStateToProps,
    mapDispatchToProps
  )(DesktopComponent);
};

export default DesktopHOC;
