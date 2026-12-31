"""Apply shared branding and microphone purpose to generated Capacitor projects."""

import json
import plistlib
import subprocess
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
ICON = ROOT / 'desktop/icon.png'
MICROPHONE = 'Flaggerism uses your microphone to record interview answers and transcribe them locally.'
ANDROID = 'http://schemas.android.com/apk/res/android'


def prepare_android():
    res = ROOT / 'android/app/src/main/res'
    manifest = res.parent / 'AndroidManifest.xml'
    ET.register_namespace('android', ANDROID)
    tree = ET.parse(manifest)
    root = tree.getroot()
    name = f'{{{ANDROID}}}name'
    if not any(element.get(name) == 'android.permission.RECORD_AUDIO' for element in root.findall('uses-permission')):
        ET.SubElement(root, 'uses-permission', {name: 'android.permission.RECORD_AUDIO'})
    tree.write(manifest, encoding='utf-8', xml_declaration=True)

    sizes = {'mdpi': 48, 'hdpi': 72, 'xhdpi': 96, 'xxhdpi': 144, 'xxxhdpi': 192}
    for density, size in sizes.items():
        directory = res / f'mipmap-{density}'
        directory.mkdir(exist_ok=True)
        for filename in ('ic_launcher.png', 'ic_launcher_round.png'):
            subprocess.run(['convert', str(ICON), '-resize', f'{size}x{size}', str(directory / filename)], check=True)
        foreground = size * 108 // 48
        subprocess.run(['convert', str(ICON), '-resize', f'{foreground}x{foreground}', str(directory / 'ic_launcher_foreground.png')], check=True)

    adaptive = res / 'mipmap-anydpi-v26'
    adaptive.mkdir(exist_ok=True)
    for filename in ('ic_launcher.xml', 'ic_launcher_round.xml'):
        (adaptive / filename).write_text(f'''<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="{ANDROID}">
    <background android:drawable="@android:color/black" />
    <foreground android:drawable="@mipmap/ic_launcher_foreground" />
</adaptive-icon>
''', encoding='utf-8')


def prepare_ios():
    app = ROOT / 'ios/App/App'
    plist = app / 'Info.plist'
    with plist.open('rb') as stream:
        info = plistlib.load(stream)
    info['NSMicrophoneUsageDescription'] = MICROPHONE
    with plist.open('wb') as stream:
        plistlib.dump(info, stream, sort_keys=False)

    privacy = app / 'PrivacyInfo.xcprivacy'
    with privacy.open('wb') as stream:
        plistlib.dump({
            'NSPrivacyTracking': False,
            'NSPrivacyCollectedDataTypes': [],
            'NSPrivacyAccessedAPITypes': [{
                'NSPrivacyAccessedAPIType': 'NSPrivacyAccessedAPICategoryFileTimestamp',
                'NSPrivacyAccessedAPITypeReasons': ['C617.1'],
            }],
        }, stream)
    subprocess.run(['ruby', '-rxcodeproj', '-e', '''
project = Xcodeproj::Project.open(ARGV[0])
group = project.main_group.find_subpath('App', false)
abort 'App source group missing' unless group
ref = group.files.find { |file| file.path == 'PrivacyInfo.xcprivacy' } || group.new_file('PrivacyInfo.xcprivacy')
target = project.targets.find { |item| item.name == 'App' }
abort 'App target missing' unless target
target.resources_build_phase.add_file_reference(ref, true)
project.save
''', str(ROOT / 'ios/App/App.xcodeproj')], check=True)

    icons = app / 'Assets.xcassets/AppIcon.appiconset'
    contents = json.loads((icons / 'Contents.json').read_text())
    for item in contents['images']:
        filename = item.get('filename')
        if filename:
            points = float(item['size'].split('x')[0])
            scale = float(item.get('scale', '1x').removesuffix('x'))
            pixels = str(round(points * scale))
            subprocess.run(['sips', '-z', pixels, pixels, str(ICON), '--out', str(icons / filename)], check=True)


if __name__ == '__main__':
    if sys.argv[1:] == ['android']:
        prepare_android()
    elif sys.argv[1:] == ['ios']:
        prepare_ios()
    else:
        sys.exit('Usage: prepare-native.py android|ios')
