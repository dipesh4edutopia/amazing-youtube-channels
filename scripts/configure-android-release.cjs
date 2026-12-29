// Configures a generated Android project without embedding passwords in Gradle.
const fs = require('node:fs');
const path = require('node:path');
const [stage, signing] = process.argv.slice(2);
if (!stage || !signing) throw Error('Usage: node configure-android-release.cjs <build-project> <private-signing-directory>');
const gradle = path.join(stage, 'android/app/build.gradle');
let source = fs.readFileSync(gradle, 'utf8');
if (!source.includes('def atlasSigning')) {
  source = `def atlasSigning = new Properties()\nrootProject.file('release-signing.properties').withInputStream { atlasSigning.load(it) }\n\n` + source;
  source = source.replace('    signingConfigs {', `    signingConfigs {
        release {
            storeFile file(atlasSigning.getProperty('storeFile'))
            storePassword file(atlasSigning.getProperty('passwordFile')).text.trim()
            keyAlias 'channel-atlas-upload'
            keyPassword file(atlasSigning.getProperty('passwordFile')).text.trim()
        }`);
}
source = source.replace(/(debug\s*\{\s*)signingConfig signingConfigs\.release/, '$1signingConfig signingConfigs.debug');
source = source.replace(/(buildTypes[\s\S]*?release\s*\{[\s\S]*?)signingConfig signingConfigs\.debug/, '$1signingConfig signingConfigs.release');
if (!/buildTypes[\s\S]*?release\s*\{[\s\S]*?signingConfig signingConfigs\.release/.test(source)) throw Error('Could not configure release signing');
if (!source.includes('CMAKE_OBJECT_PATH_MAX')) {
  source += `\n// Keep generated native object paths below Windows/Ninja path limits.\nandroid {\n    defaultConfig {\n        externalNativeBuild {\n            cmake { arguments '-DCMAKE_OBJECT_PATH_MAX=240' }\n        }\n    }\n}\n`;
}
source = source.replaceAll('CMAKE_OBJECT_PATH_MAX=128', 'CMAKE_OBJECT_PATH_MAX=240');
fs.writeFileSync(gradle, source);
const slash = value => value.replace(/\\/g, '/');
fs.writeFileSync(path.join(stage, 'android/release-signing.properties'), `storeFile=${slash(path.resolve(signing, 'channel-atlas-upload.jks'))}\npasswordFile=${slash(path.resolve(signing, 'key-password.txt'))}\n`);
console.log('Configured the release upload key; no signing passwords were logged.');
