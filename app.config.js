/**
 * Adds the phone permission texts to app.json. A plugin whose package is not installed yet is skipped, so the
 * app still starts in a browser before `npm install` has been run.
 */
const camera = 'Sahaaya reads certificates and family cards with the camera.';
const plugins = [
  ['expo-image-picker', { photosPermission: 'Sahaaya reads a certificate from a photo you choose.', cameraPermission: camera, microphonePermission: false }],
  ['expo-camera', { cameraPermission: camera, microphonePermission: false, recordAudioAndroid: false }],
  ['expo-secure-store', { faceIDPermission: false }],
];

const installed = ([name]) => {
  try {
    require.resolve(`${name}/package.json`);
    return true;
  } catch {
    return false;
  }
};

module.exports = ({ config }) => ({ ...config, plugins: [...(config.plugins ?? []), ...plugins.filter(installed)] });
