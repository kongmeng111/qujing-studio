import { releaseConfig } from './scripts/release-config.mjs';

const release = releaseConfig();

export default {
  appId: 'studio.qujing.photo',
  productName: '取景室',
  executableName: 'QujingStudio',
  artifactName: 'QujingStudio-${version}-${arch}.${ext}',
  directories: { output: 'dist', buildResources: 'build' },
  files: ['desktop/**/*', 'public/**/*', 'shared/**/*', 'desktop-assets/**/*', 'build/icon.png'],
  asar: true,
  electronFuses: {
    runAsNode: false,
    enableNodeOptionsEnvironmentVariable: false,
    enableNodeCliInspectArguments: false,
    enableEmbeddedAsarIntegrityValidation: true,
    onlyLoadAppFromAsar: true,
    grantFileProtocolExtraPrivileges: false,
  },
  forceCodeSigning: Boolean(release.url),
  ...(release.url ? { publish: { provider: 'generic', url: release.url } } : {}),
  win: {
    icon: 'build/icon.png',
    target: ['nsis'],
    ...(release.publisher ? { signtoolOptions: { publisherName: release.publisher } } : {}),
  },
  nsis: {
    oneClick: false,
    perMachine: false,
    allowToChangeInstallationDirectory: true,
    createDesktopShortcut: true,
    createStartMenuShortcut: true,
    deleteAppDataOnUninstall: false,
    shortcutName: '取景室',
    uninstallDisplayName: '取景室',
    installerLanguages: ['zh_CN', 'en_US'],
    displayLanguageSelector: false,
    artifactName: 'QujingStudio-Setup-${version}-${arch}.${ext}',
  },
  mac: {
    icon: 'build/icon.png',
    category: 'public.app-category.photography',
    target: [{ target: 'dmg', arch: ['universal'] }, { target: 'zip', arch: ['universal'] }],
    minimumSystemVersion: '13.0',
    hardenedRuntime: true,
    notarize: Boolean(release.url),
    ...(!release.url ? { identity: null } : {}),
  },
};
