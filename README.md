# KurzFiler for macOS

KurzFiler for macOS is a file manager for the **Kurzweil K2000, K2500 and K2600** instruments. It is a new version of the original KurzFiler program. It operates natively on Mac computers with Apple Silicon. It does not use Java. It also has an editor for K2000 programs.

KurzFiler for macOS can do these tasks:

- Open and save `.krz`, `.k25` and `.k26` files.
- Change WAV and AIFF audio into K2000 samples.
- Make programs and keymaps from these samples.
- Make and edit K2000 programs.
- Send the program to a K2000 through MIDI while you edit it, so that you hear each change.
- Open the programs that are in a K2000, edit them and save them there again.

![KurzFiler shows a sample and its waveform](docs/screenshot-sample.png)

## Functions

KurzFiler for macOS has all the functions of the original KurzFiler (versions 1.1d and 1.2):

- Open, join and save Kurzweil files. Use **Save As** to save a file for the K2000 (`.krz`), the K2500 (`.k25`) or the K2600 (`.k26`). When you save a file for an older instrument, KurzFiler removes the program functions that the older instrument does not have.
- Import audio files as samples. KurzFiler accepts these formats:
  - **WAV**: 8-bit, 16-bit, 24-bit and floating point, mono and stereo. KurzFiler reads the loop and the root key from the `smpl` chunk.
  - **AIFF** and **AIFF-C**.
  - Amiga **IFF 8SVX**.
- Export samples as WAV files. The WAV file contains the loop and the root key.
- Rename and delete objects. When you delete an object, you can also delete the dependants that no other object uses. You can undo and redo all changes.
- Use **Set Root Key**, **Guess Root from Name** and **AltStart to SampleEnd**.
- Use **New Instrument** to make a chromatic keymap. KurzFiler fills the gaps between the samples.
- Use **New Drumset** and **Velocity Split Keymap**.
- Use **Compact Keymap** (KCompact). This function puts all the samples of a keymap into one sample with many root keys.
- Use **Select Dependants**, **Select Users**, **Save Selected**, **Remap IDs** and **File Information**.
- Select a **Fill mode**:
  - **Fill**: KurzFiler gives new objects the first free IDs after a start number. The default start number is 200.
  - **Append**.
  - **Merge**.

These functions are new in this version:

- A waveform view. Push the Space bar to play the selected sample.
- A keyboard in the keymap view. Click a key to play it.
- An inspector. It shows the links between programs, keymaps and samples.
- A search filter, columns that you can sort, and a light mode and a dark mode.
- Mac menus, file associations, **Open Recent**, and drag and drop.

### Program editor

The program editor changes the settings of K2000 programs. Double-click a program to open it, or click **New Program**.

![The program editor shows an algorithm](docs/screenshot-program.png)

- The list on the left shows the layers. You can add, duplicate, delete and move layers.
- The tabs show the settings of the selected layer: key range, keymap, pitch, algorithm, envelopes, LFOs, ASRs, FUNs and output. Click **Program** in the list to see the effect and the other settings that all the layers use.
- Drag a slider, or type a value and push Return. For example, type `C4`, `1.2k` or `250ms`. KurzFiler selects the nearest value that the K2000 has.
- Push the Up Arrow and Down Arrow keys to change a value one step at a time. Hold Shift to change it by 10 steps.
- In the envelope graph, drag a point up or down to change the level. Drag it left or right to change the time.
- To use a different algorithm, select its number or click **Show All**. KurzFiler keeps the functions that the new algorithm also permits.
- You can undo each change.

![The program editor shows the envelopes](docs/screenshot-envelopes.png)

The editor has these limits:

- The Mac does not play the sound of a program. To hear it, connect a K2000. Refer to [Hear changes on a K2000](#hear-changes-on-a-k2000).
- It edits only K2000 programs. KurzFiler keeps programs for the K2500 and the K2600, but the editor does not open them.
- If a program contains data that KurzFiler does not know, KurzFiler keeps the program as it is and shows a message.

### Hear changes on a K2000

![The bar below the editor shows the connection](docs/screenshot-live.png)

This function is new. We did a first test with a real K2000 (OS 3.87): the program played, and a change of the pitch was heard. We did the other tests with a simulated K2000. **Save the memory of your K2000 to a disk before you use it.**

You must have a MIDI interface that is connected to MIDI In and MIDI Out of the K2000.

1. Load the file into the K2000 one time. You can load it into any bank. The K2000 must have the keymaps and samples of the program. KurzFiler finds them by their names and does not change the numbers in your file.
2. Set the K2000 to Program mode.
3. Open the program in KurzFiler.
4. Click **Hear on K2000** below the editor.
5. Play the keyboard, or click **Hold Note**. Then change the settings.

KurzFiler copies the program to a free program number in the K2000. It starts at 999 and goes down to 900. It selects this copy on the MIDI channel and sends each change to it. KurzFiler does not change your other programs, and it does not delete objects. The copy stays in the K2000 when you click **Stop**. Save the file in KurzFiler to keep the changes on your Mac.

- **Play after each change** plays a short note each time that you change a setting.
- **MIDI Settings** has the MIDI ports, the MIDI channel, the SysEx ID and a log of the messages.
- If the K2000 does not have a keymap or effect that the program uses, KurzFiler shows a message.
- If the K2000 selects a different program, set **PChgType** to Extended or Kurzweil on its MIDI XMIT page.

### Edit programs that are in a K2000

![The list of the programs in a K2000](docs/screenshot-from-k2000.png)

You can edit a program that is in your K2000 but not on your Mac. This function is new. With a real K2000 (OS 3.87), KurzFiler listed the programs and saved a changed program. We tested the replacement of a program, and large programs, only with a simulated K2000. **Save the memory of your K2000 to a disk before you use it.**

1. Connect MIDI In and MIDI Out of the K2000. Set the K2000 to Program mode.
2. Click **From K2000**. KurzFiler shows the programs in 200 to 999.
3. Select a program and click **Open**. To open more than one program, hold Command.
4. Edit the program. To hear the changes, click **Hear on K2000**.
5. Click **Save**, or **Save to K2000** below the editor. Then select where to save the program:
   - **To a new program number**: The original program stays as it is. This is the usual selection.
   - **Replace program**: The new version replaces the original program.
   - **To a .KRZ file on this Mac**: The file contains only the program. The keymaps, samples and effects stay in the K2000.

When you replace a program, KurzFiler does these checks:

- It makes sure that the K2000 still has the program that KurzFiler read. If the program changed, KurzFiler does not replace it.
- It sends a copy of the new version to a free number from 999 down and reads the copy back.
- It replaces the program and reads it back. If there is an error, KurzFiler writes the original program again.

To go back to the original after you replaced it, undo your changes and replace the program again. You can do this until you open a different document.

You cannot replace a program that is built into the K2000. Save it to a new number.

| Keymap view | Dark mode |
|---|---|
| ![Keymap view](docs/screenshot-keymap.png) | ![Dark mode](docs/screenshot-dark.png) |

## Requirements

- A Mac computer with Apple Silicon (M1 or newer).
- macOS 12 or newer.

## Installation

Apple did not notarize this application. Thus, macOS stops the application the first time that you open it. Do the procedure that follows to open it.

1. Download `KurzFiler-mac-arm64.dmg` from the [Releases](../../releases) page.
2. Double-click the DMG file. A window opens.
3. In the window, drag **KurzFiler.app** onto the **Applications** shortcut.
4. Eject the **KurzFiler** disk.
5. Open the **Applications** folder. Double-click **KurzFiler.app**. macOS shows a message. Click **Done**.
6. Open **System Settings > Privacy & Security**.
7. Click **Open Anyway**.

As an alternative to steps 5 to 7, type this command in Terminal:

```sh
xattr -dr com.apple.quarantine /Applications/KurzFiler.app
```

## Structure of the source code

| Path | Contents |
|---|---|
| `app/krz-core.js` | The file-format library. It reads and writes K2x00 files, imports and exports audio, and does all the operations on objects. It has no dependencies. It operates in Node and in a web browser. |
| `app/k2-program.js` | The settings of K2000 programs: names, ranges, displayed values, algorithms and functions. It also has the operations that change a program. It operates in Node and in a web browser. |
| `app/k2-sysex.js` | The MIDI System Exclusive messages of the K2000, and the session that keeps a copy of the program in the instrument. The session also lists, reads and saves programs. It operates in Node and in a web browser. |
| `app/live-panel.js` | The bar that connects the program editor to a K2000, and the windows that open programs from it and save them there. |
| `app/program-editor.js` | The user interface of the program editor. |
| `app/index.html`, `app.js`, `app.css` | The user interface. It also operates in a web browser. To use it in a web browser, open `app/index.html`. In a web browser, the application downloads files. It does not show save dialogs. |
| `app/main.js`, `app/preload.js` | The Electron shell. It controls the window, the Mac menus, the file dialogs and the file associations. |
| `build/package.py` | This script makes `KurzFiler.app` from the official Electron macOS arm64 runtime. It also adds an ad-hoc signature to the application. |
| `build/make_icon.py` | This script draws the application icon. |
| `test/` | The tests. These tests compare the results with the original KurzFiler. There are also tests for audio, for the user interface and for Electron. |

### Build the application

The release workflow builds the application automatically. Refer to [Releases](#releases).

To build the application on your computer, you must have these items:

- A Mac computer. Only macOS can make the DMG file. On Linux, the script makes a zip file for tests.
- Python 3.
- The `zip` and `unzip` programs.
- The Electron 39.2.7 `darwin-arm64` zip file. Get it from the [Electron releases](https://github.com/electron/electron/releases/tag/v39.2.7) page.
- [`rcodesign`](https://github.com/indygreg/apple-platform-rs). It operates on macOS and on Linux.

To build the application, type this command:

```sh
ELECTRON_ZIP=path/to/electron-v39.2.7-darwin-arm64.zip RCODESIGN=path/to/rcodesign python3 build/package.py
```

On macOS, the script writes the application to `dist/KurzFiler-mac-arm64.dmg`. On Linux, it writes `dist/KurzFiler-mac-arm64.zip`.

To start the application from the source code, install Electron. Then type `electron app`.

### Tests

The tests compare the results of this application with the results of the original program. The test harness `test/Ref.java` operates the original KurzFiler classes without a user interface. The script `difftest.js` compares their output with the output of this application. Where possible, it compares the files byte by byte.

Five tests do not use the original program. `programtest.js` does tests of the program settings. `editortest.js` operates the program editor in a web browser. `livetest.js`, `livepaneltest.js` and `synthtest.js` do tests of the MIDI connection with a simulated K2000 (`fake-k2000.js`). To examine your own files with `editortest.js`, type a folder for screenshots and then the names of the files.

```sh
node test/programtest.js
node test/livetest.js
node test/editortest.js    # Playwright for Node is necessary
node test/livepaneltest.js # Playwright for Node is necessary
```

To do the other tests, type these commands:

```sh
git clone https://github.com/SpotlightKid/kurzfiler test/.work/kurzfiler   # original source code and test files
cp path/to/KurzFiler.jar test/.work/KurzFiler.jar                           # original 1.1d jar file
python3 test/make_audio.py
node test/difftest.js      # 63 checks against the original program (a JDK is necessary)
node test/audiotest.js
python3 test/uitest.py     # Playwright is necessary
```

### Releases

The GitHub workflow `.github/workflows/release.yml` builds the DMG file on a macOS computer and publishes the release.

To make a release, do these steps:

1. Set the new version number in `app/package.json`.
2. Write the release text in `docs/release-notes/v<version>.md`. For example, `docs/release-notes/v2.1.0.md`.
3. Commit the changes and push them to `main`.
4. Make a tag with the same version number. Push the tag:

   ```sh
   git tag v2.1.0
   git push origin v2.1.0
   ```

The workflow builds the DMG file and publishes the release. It adds the SHA-256 checksum to the release text.

To build the DMG file without a release, go to **Actions > Build and release > Run workflow**. The DMG file is then available as a workflow artifact.

### Differences from the original program

This application is different from the original program in these ways. These differences are intentional.

- **KurzFiler does not change a program that has data that it does not know.** The original program read the remaining data incorrectly. Then it could damage the program when it changed the keymap numbers.
- **When you open a file, KurzFiler keeps the object numbers of the instrument.** In Fill mode, the original program changed all the numbers to start at 200.
- **KurzFiler keeps the real envelope offsets in samples with many root keys.** The original program changed these offsets. This caused damage to K2600 samples.
- **KurzFiler keeps names from `.k26` files that are longer than 16 characters.** KurzFiler makes these names shorter only when you save a file for the K2000.
- **Compact Keymap keeps the object numbers. It does not mix mono samples and stereo samples.** The original program used sample ID 1000 for each compaction.
- **When you delete an object with its dependants, KurzFiler removes only the keymaps and samples that no other object uses.**
- **Fill mode changes only the numbers of programs, keymaps and samples.** Setups and studios keep their numbers.

## License and credits

Copyright © 2026 leonardolopezchavira.

This program is free software. The **GNU General Public License, version 3**, or (at your option) a later version, applies to it. Under the terms of this license, you can distribute the program again and you can change it. Refer to the [LICENSE](LICENSE) file.

This program comes from [KurzFiler](https://github.com/SpotlightKid/kurzfiler), © 2001–2008 Marc Halbrügge and Sven Thoennissen. The original KurzFiler has the GNU GPL version 2 or (at your option) a later version. Because of the "or a later version" clause, you can distribute this version under GPLv3.

Kurzweil, K2000, K2500 and K2600 are trademarks of their owners. This project has no relation with these owners.
