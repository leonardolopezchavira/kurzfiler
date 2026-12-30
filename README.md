# KurzFiler for macOS and Windows

KurzFiler is a file manager for the **Kurzweil K2000, K2500 and K2600** instruments. It is a new version of the original KurzFiler. It operates on Mac computers with Apple Silicon and on Windows computers. It does not use Java. It also has editors for K2000 programs, keymaps, samples and setups, and a library that finds the programs in your files.

KurzFiler can do these tasks:

- Open and save `.krz`, `.k25` and `.k26` files.
- Change WAV and AIFF audio into K2000 samples.
- Make programs and keymaps from these samples.
- Make and edit K2000 programs.
- Make and edit keymaps.
- Change the start, the loop and the end of samples.
- Make and edit K2000 setups, with a maximum of three programs on the keyboard.
- Find a program in all the files of a folder, and put programs from different files into one file.
- Show two files side by side, and copy programs, layers, keymaps and samples from one file to the other.
- Send the program to a K2000 through MIDI while you edit it. Thus, you can hear each change.
- Play programs, keymaps and setups on your computer, without a K2000. The ROM files of a K2000 are [necessary for this](#hear-programs-without-a-k2000).
- Open programs and setups from the memory of a K2000, edit them, and save them in the K2000 again.
- Send and receive the keymaps, samples and effect of a program through MIDI.

The pictures and the key names in this document are for macOS. On Windows, there are these differences:

| macOS | Windows |
|---|---|
| Command key (⌘) | Ctrl key |
| Option key | Alt key |
| Return key | Enter key |
| **KurzFiler > Fill Mode** | **Options > Fill Mode** |
| **KurzFiler > About KurzFiler** | **Help > About KurzFiler** |
| **Show in Finder** | **Show in Folder** |
| **To a .KRZ file on this Mac** | **To a .KRZ file on this computer** |
| **Hear on Mac** | **Hear on Computer** |

**The Windows version is new.** We did tests of the installation, the files and the library on Windows. We also connected a K2000 to a computer with Windows 11. The K2000 played programs from the library correctly. We did not do a test of the other MIDI functions with a K2000 on Windows.

![KurzFiler shows a sample and its waveform](docs/screenshot-sample.png)

## Functions

KurzFiler has all the functions of the original KurzFiler (versions 1.1d and 1.2):

- Open, join and save Kurzweil files. Use **Save As** to save a file for the K2000 (`.krz`), the K2500 (`.k25`) or the K2600 (`.k26`). An older instrument does not have all the program functions. KurzFiler removes these functions when you save a file for that instrument.
- Import audio files as samples. KurzFiler accepts these formats:
  - **WAV**: 8-bit, 16-bit, 24-bit and floating point, mono and stereo. KurzFiler reads the loop and the root key from the `smpl` chunk.
  - **AIFF** and **AIFF-C**.
  - Amiga **IFF 8SVX**.
- Export samples as WAV files. The WAV file contains the loop and the root key.
- Rename and delete objects. When you delete an object, you can also delete the dependants that no other object uses. You can undo and redo all changes to objects.
- Use **Set Root Key**, **Guess Root from Name** and **AltStart to SampleEnd**.
- Use **New Instrument** to make a chromatic keymap. KurzFiler also uses the samples for the keys between the root keys.
- Use **New Drumset** and **Velocity Split Keymap**.
- Use **Compact Keymap** (KCompact). This function puts all the samples of a keymap into one sample with many root keys.
- Use **Select Dependants**, **Select Users**, **Save Selected**, **Remap IDs** and **File Information**.
- Select a **Fill mode**:
  - **Fill**: KurzFiler gives new objects the first free IDs after a start number. The initial start number is 200.
  - **Append**.
  - **Merge**.

KurzFiler also has these functions that the original KurzFiler does not have:

- A waveform view. Push the Space bar to play the selected sample.
- A keyboard in the keymap view. Click a key to play it.
- An inspector. It shows the links between programs, keymaps and samples.
- A search filter, columns that you can sort, and a light mode and a dark mode.
- Editors for programs, keymaps and samples.
- A library with the programs of all your files.
- A connection to a K2000 through MIDI.
- A sound engine that plays programs without a K2000. You can play it with a MIDI keyboard.
- Menus, file associations, **Open Recent**, and drag and drop.

### Program editor

The program editor changes the parameters of K2000 programs. Double-click a program to open it, or click **New Program**.

![The program editor shows an algorithm](docs/screenshot-program.png)

- The list on the left shows the layers. You can add, duplicate, delete and move layers.
- The tabs show the parameters of the selected layer: key range, keymap, pitch, algorithm, envelopes, LFOs, ASRs, FUNs and output. Click **Program** in the list to see the effect and the other parameters that all the layers use.
- Drag a slider, or type a value and push Return. For example, type `C4`, `1.2k` or `250ms`. KurzFiler selects the nearest value that the K2000 has.
- Push the Up Arrow and Down Arrow keys to change a value one step at a time. Hold Shift to change it by 10 steps.
- The **Algorithm** tab also shows the envelopes that control the selected block. The **Envelopes** tab shows one large envelope. Click the name of an envelope to see it.
- In the envelope graph, drag a point up or down to change the level. Drag it to the left or to the right to change the time.
- To use a different algorithm, select its number or click **Show All**. KurzFiler keeps the functions that the new algorithm can also use.
- To hear the program, click **Hear on Mac** or **Hear on K2000** below the editor. **Hear on Mac** operates only with the ROM files of a K2000. Refer to [Hear programs without a K2000](#hear-programs-without-a-k2000) and [Hear changes on a K2000](#hear-changes-on-a-k2000).
- You can undo each change.
- The **Save** button is at the top right. Click the arrow adjacent to it to see the other save functions.

![The program editor shows the envelopes](docs/screenshot-envelopes.png)

The editor has these limits:

- It edits only K2000 programs. KurzFiler keeps programs for the K2500 and the K2600, but the editor does not open them.
- KurzFiler does not change a program that contains unknown data. When you open this program in the editor, KurzFiler shows a message.

### Keymap editor

A keymap tells the K2000 which sample each key plays. Double-click a keymap to open it, or select **Object > New Keymap**. In the program editor, click **Edit Keymap** on the **Keymap & Pitch** tab.

![The keymap editor shows the key ranges and the velocity ranges](docs/screenshot-keymap-editor.png)

The graph shows the keys from C0 thru G10. Each block is a key range. If the keymap has velocity ranges, the loud range is at the top.

- Click a key range to select it. Click a key of the keyboard to hear it.
- Drag the edge of a key range to move it. You can also type the low key and the high key.
- To make a new key range, drag across the keys. Then change the sample, the tuning or the volume.
- To use a different sample, select it from the list. The list shows the samples of the file and the ROM samples of the K2000.
- To use an audio file, click **Import Audio File**. KurzFiler adds the sample to the file and to the selected keys.
- To remove a sample from the keymap, select one of its key ranges and click **Remove Sample**. Its keys become silent. If no other keymap uses the sample, KurzFiler can also delete it from the file. KurzFiler does not delete samples from the K2000.
- If a sample has more than one root key, click **Use All Root Keys**. Then each key plays the sound with the nearest root key.
- Click **Original Pitch** to hear the sample at its recorded pitch on the low key.
- To add a velocity range, click **Add** on the left. Then select its softest and loudest levels.
- You can undo each change.

More than one program can use the same keymap. The list on the left shows these programs. When you open such a keymap from a program, KurzFiler shows a question. Click **Use a Copy** to change only that program. Click **Change All Programs** to change all the programs that use the keymap. If you open the keymap from the list of objects, the changes go to all these programs.

If the keymap is not in your file, KurzFiler can read it from the K2000. If it is a ROM keymap, KurzFiler makes a copy with a new number.

When you click **Hear on K2000**, KurzFiler sends a copy of the keymap with the name `KurzFiler Edit`. The copy gets the highest free number from 900 thru 999. If these numbers are all in use, it gets the highest free number from 200 thru 599, and then from 600 thru 899. When you save the program in the K2000, KurzFiler sends the changed keymap to a free number. It does not replace the initial keymap.

The editor has these limits:

- It cannot divide a keymap into two keymaps, or make one keymap from two keymaps.
- The keymap editor of the K2000 accepts a maximum of three velocity ranges. KurzFiler accepts eight.

This function is new. We did a test with a K2000 that has OS 3.87. The changes had the correct sound during the edit. We used only a simulated K2000 for the other tests.

### Sample editor

The sample editor changes the start, the loop and the end of a sample. Double-click a sample to open it. In the keymap editor, click **Edit Sample**.

![The sample editor shows the waveform and the loop](docs/screenshot-sample-editor.png)

- Drag the line **S** to move the start and the line **E** to move the end. Drag the line **L** to move the start of the loop.
- The line **A** is the alternative start. The K2000 uses it when the **Alt Switch** of the layer is on.
- You can also type a value and push Return. Type a number of samples, or a time such as `250ms` or `1.5s`.
- To move a point one sample at a time, click its line. Then push the Left Arrow and Right Arrow keys. Hold Shift to move it by 10 samples.
- When you drag a point, it goes to the nearest zero crossing. This prevents clicks. To stop this function, hold the Option key or clear **Snap to zero crossings**.
- Click **‹** or **›** adjacent to a value to go to the previous or the next zero crossing.
- **Loop joint** shows the end of the loop on the left and the start of the loop on the right. If the line has a step in the middle, you can hear a click.
- Push the Space bar to hear the sample. You can move the loop while the sample plays.
- To zoom, move two fingers apart on the trackpad. As an alternative, hold the Ctrl key and turn the mouse wheel, or click **+** and **−**. To move the view, drag the small waveform.
- If a sample has more than one root key, select the root key on the left. Each root key has its own points.
- You can undo each change.

KurzFiler removes the sound before the start and after the end when it writes the file. Before you close the file in KurzFiler, you can move the points out again.

The editor has these limits:

- KurzFiler cannot edit a sample that uses sound from the ROM of the K2000.
- You cannot put the alternative start after the end.
- KurzFiler does not send a sample to the K2000 while the sample editor is open. After you close it, KurzFiler can send the changed sample as a new object. The old sample stays in the K2000.

This function is new. We did a test of the start, the loop and the end on a Mac. We used only a simulated K2000 for the other tests.

### Setup editor

A setup plays a maximum of three programs at the same time. Each program is in a zone, which has its own keys. Double-click a setup to open it.

![The setup editor shows three zones above a keyboard](docs/screenshot-setup-editor.png)

To make a setup:

1. Select one, two or three programs in the list. To select more than one, hold the Command key.
2. Select **Object > New Setup**. Each program gets a zone with the full keyboard.
3. Drag the edges of the zones to make a split.

- Click a zone to select it. Then select its program. The list shows the programs of the file and the ROM programs 1 thru 199 of the K2000.
- To set the keys of a zone, drag its edges, drag across the keyboard, or type the low key and the high key.
- Give each program its own MIDI channel. The K2000 plays only one program on each channel. If two programs use the same channel, KurzFiler shows a message.
- Set **Mode** to **Off** to stop a zone. The other modes play the K2000, a different instrument at its MIDI Out, or both.
- Change the volume, the transposition, the pitch bend and the six controllers of each zone.
- The effect and its mix are for all three zones.
- Click **Edit Program** to edit the program of the zone. Push Esc to go back to the setup.
- You can undo each change.

To save the setup in the K2000, click the arrow adjacent to the save button. Then click **Save to K2000**. If the K2000 does not have a program of the setup, KurzFiler sends it to a free number. KurzFiler can also send its keymaps, samples and effect. The setup in the K2000 uses these numbers, and your file does not change. To play the setup, push the SETUP button on the K2000 and select its number.

KurzFiler can replace a setup of the K2000 only if it read or saved that setup while the file was open. The setup in the K2000 must also be the same as before. If the transfer has an error, KurzFiler writes the previous version again.

To make a backup of the setups in your K2000:

1. Click **Open from K2000**, and then click **Setups**.
2. Click **Select All**, and then click **Open**. KurzFiler also reads the programs and effects that the setups use from the memory of the K2000.
3. Click **Save to File**. KurzFiler can also add the keymaps and samples of the programs to the file.

The list shows which setups are built in. You cannot lose these setups. Each memory bank of the K2000 has space for 100 setups, thus you can also save setups with the numbers 200 thru 999.

When you copy a setup to a different file, its programs come with it. When you delete a setup, its programs stay in the file.

The editor has these limits:

- To hear the setup while you edit it, click **Hear on Mac**. Refer to [Hear programs without a K2000](#hear-programs-without-a-k2000).
- KurzFiler does not send each change to the K2000 while you edit a setup. To hear the setup on the K2000, save it there.
- KurzFiler cannot edit the setups of the K2500 and the K2600. It keeps them as they are.

This function is new. We did a test with a K2000 that has OS 3.87. KurzFiler made a setup, saved it in a file, opened it again and sent it to the K2000. We used only a simulated K2000 for the other tests.

### Two files side by side

You can open two files at the same time. Then you can copy objects from one file to the other.

![Two files side by side](docs/screenshot-two-files.png)

1. Open a file.
2. Click **Add Second File** above the list.
3. Click **Open File** in the new list. To make a new file, keep the list empty.
4. Drag a program, a keymap or a sample from one list to the other. To drag more than one object, hold the Command key and click each object first.

As an alternative to step 4, select the objects and click **Copy to Other File**.

KurzFiler also copies the keymaps, the samples and the effect that a program uses. If the other file has the same object, KurzFiler uses that object and does not make a second copy. The objects get their numbers from the **Fill mode**. In **Merge** mode, KurzFiler shows a question before it replaces objects.

To copy one layer:

1. Click the arrow adjacent to a program. KurzFiler shows its layers.
2. Drag a layer to a program in the other list. You can also drag it to a different program in the same list.

The layer becomes the last layer of that program. Its keymaps and samples come with it. The effect and the other parameters of the program do not change.

A line at the top shows the active file. This is the file that you clicked last. **Save**, **Undo** and the other commands are for the active file. To close a file, click the **X** at the top of its list.

This function has these limits:

- If a program uses a keymap that is not in its file, KurzFiler shows a message. It cannot copy that keymap.
- Songs, QA banks and the setups of the K2500 and K2600 keep their initial program numbers.
- KurzFiler does not copy the KDFX studio of a K2500 or K2600 program.
- You can copy layers only between K2000 programs.

This function is new. We did a test with a K2000 that has OS 3.87. A file with copied programs operated correctly.

### Library

The library shows the programs of all the Kurzweil files in a folder and its subfolders. Use it to find a program when you do not know its file.

![The library shows the programs of many files](docs/screenshot-library.png)

1. Click **Library**.
2. Click **Select Folder** and select the folder with your files. KurzFiler reads the files. It does not change them.
3. Type a part of the name of a program or a file.
4. Click a program to see its files.
5. Double-click the program, or click **Open**. KurzFiler opens the file and selects the program.

The second column shows what each program needs:

- **Built-in sounds**: The program uses only sounds that each K2000 has.
- **A size, for example "43 KB of samples"**: The program uses samples that are in the same file.
- **Needs another ROM**: The program uses an optional sound ROM that your K2000 does not have. To select the ROMs that you have, click **Sound ROMs**.
- **Something missing**: The program uses keymaps or samples that are not in its file, or the sound of a sample is not complete.
- **K2500 or K2600**: The program is for one of these instruments.

KurzFiler hides the programs that do not play fully. To see them, click their group on the left, or clear **Hide what will not play**. KurzFiler does not examine the effects of the programs.

To see only the programs in one folder, click the folder on the left. To see its subfolders, double-click the folder, or click the **›** symbol. To go back, click the **‹** button above the folder.

#### Favorites, tags and notes

- To add a program to your favorites, click its star. To see your favorites, click **Favorites** on the left.
- To add a tag, select the program and click **Add Tag**. Type the tag and push Enter. The tags that you use are on the left. Click a tag to see its programs.
- To add a note, type it below **Your note**.

The search also finds words in tags and notes. KurzFiler shows your favorites and the programs of a tag also when they do not play fully.

KurzFiler keeps favorites, tags and notes in one file on your computer. On macOS, this file is `~/Library/Application Support/KurzFiler/library-marks.json`. On Windows, it is `%APPDATA%\KurzFiler\library-marks.json`. KurzFiler does not change your Kurzweil files. If you change a program and save it in the same file with the same name and number, KurzFiler finds it again.

#### Hear a program from the library

Select a program and click **Hear on K2000**. KurzFiler sends a copy of the program to a free program number, and does not open its file. Read [Hear changes on a K2000](#hear-changes-on-a-k2000) before you do this for the first time.

Then use the arrow keys, or click other programs. KurzFiler sends each program that has the text **Built-in sounds**, and you can play it on the K2000. For a program with samples, click **Hear on K2000**. To set the note, use the field at the bottom right. To hear a note for each program that you select, select **Play a note when you select**.

If the K2000 does not have the keymaps, samples and effect of the program, KurzFiler asks before it sends them. Samples can take many minutes. These objects stay in the K2000. When its memory is full, delete the objects on the K2000 that you do not need.

#### Put programs from many files into one file

1. Select a program and click **Add to New File**. KurzFiler makes a new file with the program, its keymaps, its samples and its effect.
2. Select a different program and click **Add to File**. Do this for each program.
3. Click **Objects** to see the file. Then click **Save**.

#### Repeats and new files

Many files contain the same programs. KurzFiler shows such programs one time. They have the same name and the same data, and their samples have the same size. To see each copy, clear **Hide repeats**.

KurzFiler keeps the results on your computer. When you open the library again after a start, KurzFiler reads only new and changed files. To do this at a different time, click **Look for New Files**.

This function is new. We used the library on a Mac. We used only a simulated K2000 for the test of **Hear on K2000** in the library. The library is only in the application, not in a web browser.

### Hear programs without a K2000

![The bar below the editor shows that the Mac plays the program](docs/screenshot-hear-on-mac.png)

KurzFiler has a sound engine. It plays programs, keymaps and setups on your computer, and a K2000 is not necessary. It is the engine of [K2000 Reborn](https://github.com/rommix0/kurzweil-k2000-reborn). It operates as a K2000 with operating system 3.87 and 64 MB of sample memory.

**Hear on Mac operates only with the ROM files of a K2000.** On Windows, the name of this function is **Hear on Computer**. KurzFiler does not contain the ROM files, and we cannot supply them. If you use K2000 Reborn, you can use the same folder. Without these files, all the other functions of KurzFiler operate.

These 14 files are necessary:

| ROM | Usual file name | Size |
|---|---|---|
| Operating system 3.87, high | `Kurzweil-Engine-387C-HI.dat` | 512 KB |
| Operating system 3.87, low | `Kurzweil-Engine-387C-LO.dat` | 512 KB |
| Setup ROM 6.0, high | `K2VPhi,v,6,0.BIN` | 256 KB |
| Setup ROM 6.0, low | `K2VPlo,v,6,0.BIN` | 256 KB |
| Sound ROM 1, high | `k2m1h_25da__830106-01__=c=1991_yca__japan_9322_d.ide6ed.u38` | 1 MB |
| Sound ROM 1, low | `k2m1l_20fe__830107-01__=c=1991_yca__japan_9324_d.idb9a4.u43` | 1 MB |
| Sound ROM 2, high | `k2m2h_de34__830108-01__=c=1991_yca__japan_9324_d.id0000.u39` | 1 MB |
| Sound ROM 2, low | `k2m2l_1bdf__830109-01__=c=1991_yca__japan_9324_d.id836c.u44` | 1 MB |
| Sound ROM 3, high | `k2m3h_0e87__830110-01__=c=1991_yca__japan_9324_d.iddbfa.u40` | 1 MB |
| Sound ROM 3, low | `k2m3l_3cde__830111-01__=c=1991_yca__japan_9329_d.ide8b5.u46` | 1 MB |
| Sound ROM 4, high | `k2m4h_3f2d__830112-01__=c=1991_yca__japan_9324_d.iddbdb.u42` | 1 MB |
| Sound ROM 4, low | `k2m4l_2e6d__830113-01__=c=1991_yca__japan_9327_d.id3199.u47` | 1 MB |
| Effects processor | `K2audio,v,4.BIN` | 64 KB |
| Character set of the display | `lm24014w_0101.bin` | 1 KB |

These are the usual names of the files. You can use them to find the files. A file with a different name also operates, because KurzFiler examines the contents. The contents must be the same as in these ROM versions.

As an alternative to setup ROM 6.0, you can use one of these pairs. The setup ROM contains the built-in programs and keymaps. Thus, the built-in sounds are not the same with each version.

| ROM | Usual file name | Size |
|---|---|---|
| Setup ROM 1.2, high | `k2j-k2rj_su_hi__v12ts_5e89__=c=_1993_yca.m27c1001.u5` | 128 KB |
| Setup ROM 1.2, low | `k2j-k2rj_su_lo__v12ts_2f52__=c=_1993_yca.m27c1001.u2` | 128 KB |
| Setup ROM 1.0, high | `kurzweil_k2000r_setup_rom_v1_0_HI.BIN` | 512 KB |
| Setup ROM 1.0, low | `kurzweil_k2000r_setup_rom_v1_0_LO.BIN` | 512 KB |
| Setup ROM K2VX 5.00, high | `K2VX SETUP HI V 5.00 676D.BIN` | 512 KB |
| Setup ROM K2VX 5.00, low | `K2VX SETUP LO V 5.00 5E13.BIN` | 512 KB |

These files are optional. They are necessary only for programs that use the sounds of these ROMs. The setup ROM K2VX 5.00 is also necessary for them.

| ROM | Usual file name | Size |
|---|---|---|
| Orchestral ROM 1 | `k2xxrom1-1__830114-01n__2003kurzweil__0402.u1` | 2 MB |
| Orchestral ROM 2 | `k2xxrom1-2__830115-01n__2003kurzweil__0402.u2` | 2 MB |
| Orchestral ROM 3 | `k2xxrom1-3__830116-01n__2003kurzweil__0402.u3` | 2 MB |
| Orchestral ROM 4 | `k2xxrom1-4__830117-01n__2003kurzweil__0402.u4` | 2 MB |
| Contemporary ROM 1 | `k2xxrom2-1__830146-01n__2003kurzweil__0402.u1` | 2 MB |
| Contemporary ROM 2 | `k2xxrom2-2__830147-01n__2003kurzweil__0402.u2` | 2 MB |
| Contemporary ROM 3 | `k2xxrom2-3__830148-01n__2003kurzweil__0403.u3` | 2 MB |
| Contemporary ROM 4 | `k2xxrom2-4__830134-01n__2003kurzweil__0402.u4` | 2 MB |

Put all the files in one folder. Subfolders are permitted. If a necessary file is not in the folder, KurzFiler shows its name.

Do these steps:

1. Select a program in the list of objects or in the library. As an alternative, open a program, a keymap or a setup.
2. Click **Hear on Mac**. On Windows, click **Hear on Computer**.
3. The first time, click **Select Folder** and select the folder with the ROM files. The engine then prepares its memory. This takes less than a minute, and only one time.
4. Play your MIDI keyboard. As an alternative, click **Hold Note**, or select **Play after each change** and change the program.

It is not necessary to open the program editor. In the list of objects, the buttons **Hear on Mac** and **Hear on K2000** are above **Edit Program**. When two files are side by side, the buttons are at the bottom of the window.

![The list of objects, with the program that the Mac plays](docs/screenshot-hear-from-list.png)

In the list and in the library, use the arrow keys or click other programs. KurzFiler loads each program that you select, also a program with samples. Then you can play it. To hear a note for each program that you select, select **Play a note when you select**.

- KurzFiler loads the keymaps, the samples and the effect of the program from its file. A program with small samples starts in less than a second. A program with 64 MB of samples can take one or two seconds.
- If the program uses an object that the file and the engine do not have, KurzFiler shows a message.
- KurzFiler uses all the MIDI inputs of the computer and all MIDI channels. It uses the notes, the wheels, the pressure and the pedals, but not the program changes. You can also play the keyboard of a K2000. Then the K2000 also plays its own sound.
- To select a different folder with ROM files, click **Object > Sound Engine**.
- With the optional ROM files, the engine plays programs that your K2000 cannot play without these ROMs.
- KurzFiler keeps the location of the folder and the memory of the engine in its settings folder. It does not change your ROM files.

This function is new. We used it on a Mac with programs from the library and a MIDI keyboard. We did not do a test of the sound on Windows. The function is only in the application, not in a web browser.

### Hear changes on a K2000

![The bar below the editor shows the connection](docs/screenshot-live.png)

**CAUTION: Save the data in the K2000 memory to a disk before you use this function. KurzFiler writes data to this memory.**

This function is new. We did a test with a K2000 that has OS 3.87. The K2000 played a new program, and a change of the pitch had an effect on the sound. We did the other tests with a simulated K2000.

You must have a MIDI interface. Connect it to the **MIDI In** and **MIDI Out** connectors of the K2000.

1. Set the K2000 to Program mode.
2. Open the program in KurzFiler.
3. Click **Hear on K2000** below the editor.
4. If KurzFiler shows a list of objects that the K2000 does not have, click **Send**. Refer to [Send keymaps, samples and effects](#send-keymaps-samples-and-effects).
5. Play the keyboard, or click **Hold Note**.
6. Change the parameters.
7. To keep the changes on your computer, click **Save to File** at the top right.

KurzFiler finds each keymap and effect in the K2000 by its name. It does not change the numbers in your file.

KurzFiler makes a copy of the program in the K2000. The copy gets the highest free number from 900 thru 999. If these numbers are all in use, it gets the highest free number from 200 thru 599, and then from 600 thru 899. Thus KurzFiler also operates with a K2000 that has the Orchestral and Contemporary ROMs, which fill 600 thru 999. KurzFiler selects this copy on the MIDI channel and sends each change to it. It does not change your other programs, and it does not delete objects. When you click **Stop**, the copy stays in the K2000.

- **Play after each change** plays a short note each time that you change a parameter.
- **MIDI Settings** shows the MIDI interface, the MIDI channel, the SysEx ID and a list of the MIDI messages.
- If the K2000 does not have a keymap or effect that the program uses, KurzFiler shows a message. If the object is in your file, KurzFiler can send it.
- On Windows, only one program at a time can use a MIDI interface. If KurzFiler does not find the interface, close KurzFiler and the other programs that use MIDI. Then open KurzFiler again.
- If the K2000 selects a different program, set **PChgType** to **Extended** or **Kurzweil**. This parameter is on the **XMIT** page of the K2000 MIDI mode.

### Send keymaps, samples and effects

![The window shows the objects that the K2000 does not have](docs/screenshot-send.png)

A program can use keymaps, samples and an effect from its file. If the K2000 does not have them, the program is silent or has an incorrect sound. When you click **Hear on K2000** or **Save to K2000**, KurzFiler finds the objects that are missing and shows a list of them. Click **Send** to send them through MIDI.

- KurzFiler writes only to free numbers from 200 thru 999. It uses the number from your file if that number is free. It does not replace or delete your objects.
- If an object gets a different number, KurzFiler changes the references in the K2000. It does not change your file.
- KurzFiler reads each object again to make sure that it is correct. For samples, it compares only the data about the sample, not all of the sound.
- MIDI is slow. One second of a mono sample at 44.1 kHz is approximately 52 seconds of MIDI data. For large samples, it is better to load the file from the disk of the K2000. Select an empty bank, and use the **Append** method.
- The K2000 does not keep the sound of its samples when you set the power to off. KurzFiler finds this condition and can send the samples again. The old objects stay in the K2000. Delete them there if you do not need them.
- If you stop a transfer, an incomplete sample can stay in the K2000. KurzFiler tells you its number. Delete it on the K2000.

This function is new. We did a test with a K2000 that has OS 3.87. KurzFiler found the missing objects of a program and sent them. Then the program had the correct sound. We did the other tests with a simulated K2000.

### Edit programs that are in a K2000

![The list of the programs in a K2000](docs/screenshot-from-k2000.png)

**CAUTION: Save the data in the K2000 memory to a disk before you use this function. KurzFiler writes data to this memory.**

You can edit a program that is in your K2000 but not on your computer. This function is new. We did a test with a K2000 that has OS 3.87. KurzFiler showed the correct list of programs. It saved a changed program with a new number, and it also replaced a program correctly. We used only a simulated K2000 for the tests of large programs.

1. Connect the MIDI interface to the **MIDI In** and **MIDI Out** connectors of the K2000.
2. Set the K2000 to Program mode.
3. Click **Open from K2000**. KurzFiler shows the programs from 200 thru 999.
4. Select a program. To select more than one program, hold the Command key.
5. Click **Open**.
6. Edit the program. To hear the changes, click **Hear on K2000**.
7. Click **Save to K2000** at the top right.
8. Select one of these functions:
   - **To a new program number**: KurzFiler saves the program with a free number. The initial program does not change.
   - **Replace program**: The new version replaces the initial program.
   - **To a .KRZ file on this Mac**: The file contains the program and its keymaps, samples and effect.
9. Click **Save**.

To save a program from a file in the K2000, click the arrow adjacent to **Save to File**. Then click **Save to K2000**.

When you replace a program, KurzFiler does these steps:

1. It compares the program in the K2000 with the program that you opened. If they are different, KurzFiler does not replace the program.
2. It sends a test copy of the new version to a free number, usually the highest one from 900 thru 999. Then it reads the copy to make sure that it is correct. The copy stays in the K2000.
3. It replaces the program and reads it again. If there is an error, KurzFiler writes the initial program to the K2000 again.

To get the initial program back, undo your changes and replace the program again. You can do this until you open a different file.

You cannot replace a ROM program of the K2000. Save it with a new number.

### The samples in the file

KurzFiler reads the keymaps, the effects and the data about the samples from the K2000. The file does not contain ROM objects, because each K2000 has them. If the program uses samples from the sample memory (RAM), KurzFiler shows a list of them. Select one of these functions:

- **Get them from a .KRZ file on this Mac**: Select the file that you loaded into the K2000. The samples are the same as in that file.
- **Read them from the K2000 through MIDI**: This is slow. One second of a mono sample at 44.1 kHz is approximately 52 seconds of MIDI data. OS 3.87 also does not send one low bit of each value. The difference is very small.
- **Save without these samples**: The file does not contain the samples.

The K2000 does not send samples that have copy protection. If the file cannot contain an object, KurzFiler tells you before it saves the file. On a K2000 with OS 3.87, KurzFiler saved a program with a sample that it read through MIDI. The program operated correctly when we loaded the file again. We used only a simulated K2000 for the test of samples from a .KRZ file.

| Keymap view | Dark mode |
|---|---|
| ![Keymap view](docs/screenshot-keymap.png) | ![Dark mode](docs/screenshot-dark.png) |

## Requirements

For macOS:

- A Mac computer with Apple Silicon (M1 or newer).
- macOS 12 or newer.

For Windows:

- A 64-bit computer with Windows 10 or Windows 11.

For **Hear on Mac** and **Hear on Computer**:

- The ROM files of a K2000. Refer to [the list of the files](#hear-programs-without-a-k2000).

## Installation on macOS

Apple did not notarize this application. Thus, macOS stops the application the first time that you open it. Do this procedure to open it.

1. Download `KurzFiler-mac-arm64.dmg` from the [Releases](../../releases) page.
2. Double-click the DMG file. A window opens.
3. In the window, drag **KurzFiler.app** onto the **Applications** shortcut.
4. Eject the **KurzFiler** disk.
5. Open the **Applications** folder. Double-click **KurzFiler.app**. macOS shows a message. Click **Done**.
6. Open **System Settings > Privacy & Security**.
7. Click **Open Anyway**.

As an alternative to steps 5 thru 7, type this command in Terminal:

```sh
xattr -dr com.apple.quarantine /Applications/KurzFiler.app
```

## Installation on Windows

This application does not have a paid signature. Thus, Windows can show a message the first time that you open the installer.

1. Download `KurzFiler-windows-x64-setup.exe` from the [Releases](../../releases) page.
2. If the browser shows a warning, keep the file.
3. Double-click the file.
4. If Windows shows the message "Windows protected your PC", click **More info**. Then click **Run anyway**.
5. Do the steps that the installer shows. An administrator password is not necessary.

After the installation, `.krz`, `.k25` and `.k26` files open in KurzFiler when you double-click them. If Windows asks for an application, select KurzFiler.

To install a new version, do the same procedure again. To remove KurzFiler, open **Settings > Apps** in Windows. The favorites, tags and notes of the library stay on the computer.

## Structure of the source code

| Path | Contents |
|---|---|
| `app/krz-core.js` | The file-format library. It reads and writes K2x00 files, imports and exports audio, and does all the operations on objects. It has no dependencies. It operates in Node and in a web browser. |
| `app/k2-program.js` | The parameters of K2000 programs: names, ranges, the values on the screen, algorithms and functions. It also has the operations that change a program. It operates in Node and in a web browser. |
| `app/k2-objects.js` | Changes keymaps, effects and samples from the form in a file to the form in the K2000, and the reverse. It operates in Node and in a web browser. |
| `app/k2-sysex.js` | The MIDI System Exclusive messages of the K2000, and the session that keeps a copy of the program in the instrument. The session also lists, reads and saves programs, and sends keymaps, effects and samples. It operates in Node and in a web browser. |
| `app/live-panel.js` | The bar that connects the program editor to a K2000. It also has the windows that open and save the programs of the K2000. |
| `app/engine-player.js` | Finds what the sound engine needs to play a program or a setup, and starts the engine. |
| `app/k2-engine.js`, `app/k2-engine-out.js`, `app/k2.wasm` | The sound engine and its connection to the sound output of the computer. |
| `engine/` | The source code of `app/k2.wasm`, from K2000 Reborn. |
| `app/program-editor.js` | The user interface of the program editor. |
| `app/k2-keymap.js` | The key ranges, the velocity ranges and the ROM samples for the keymap editor. It operates in Node and in a web browser. |
| `app/keymap-editor.js` | The user interface of the keymap editor. |
| `app/k2-sample.js` | The points of a sample and the zero crossings. It operates in Node and in a web browser. |
| `app/sample-editor.js` | The user interface of the sample editor. |
| `app/k2-setup.js` | The parameters of K2000 setups and the names of the ROM programs. It operates in Node and in a web browser. |
| `app/setup-editor.js` | The user interface of the setup editor. |
| `app/k2-library.js` | Finds what each program needs, and finds the programs that are the same. It operates in Node and in a web browser. |
| `app/library-scan.js` | Reads the programs of all the files in a folder and keeps the results. |
| `app/library-panel.js` | The user interface of the library. |
| `app/index.html`, `app.js`, `app.css` | The user interface. It also operates in a web browser. To use it in a web browser, open `app/index.html`. In a web browser, the application downloads files. It does not show save dialogs. |
| `app/platform.js` | The differences between macOS and Windows: key names, words, file names and paths. It operates in Node and in a web browser. |
| `app/write-file.js` | Writes files. An error does not cause damage to the old file. |
| `app/main.js`, `app/preload.js` | The Electron shell. It controls the window, the menus, the file dialogs and the file associations. |
| `build/package.py` | This script makes `KurzFiler.app` from the official Electron macOS arm64 runtime. It also adds an ad-hoc signature to the application. |
| `build/package_windows.py`, `build/installer.iss` | These files make `KurzFiler.exe` from the official Electron Windows x64 runtime, and its installer. |
| `build/app_files.py` | The list of the files in the application. If you add a file to `app/`, add it to this list. |
| `build/make_icon.py` | This script draws the application icon. |
| `test/` | The tests. These tests compare the results with the original KurzFiler. There are also tests for audio, for the user interface and for Electron. |

### Build the application

The release workflow builds the application automatically. Refer to [Releases](#releases).

To build the macOS version on your computer, you must have these items:

- A Mac computer. Only macOS can make the DMG file. On Linux, the script makes a zip file for tests.
- Python 3.
- The `zip` and `unzip` programs.
- The Electron 39.2.7 `darwin-arm64` zip file. Get it from the [Electron releases](https://github.com/electron/electron/releases/tag/v39.2.7) page.
- [`rcodesign`](https://github.com/indygreg/apple-platform-rs). It operates on macOS and on Linux.

To build the macOS version, type this command:

```sh
ELECTRON_ZIP=path/to/electron-v39.2.7-darwin-arm64.zip RCODESIGN=path/to/rcodesign python3 build/package.py
```

On macOS, the script writes the application to `dist/KurzFiler-mac-arm64.dmg`. On Linux, it writes `dist/KurzFiler-mac-arm64.zip`.

To build the Windows version, you must have a Windows computer with these items:

- Python 3.
- [Inno Setup 6](https://jrsoftware.org/isinfo.php).
- The Electron 39.2.7 `win32-x64` zip file.
- [`rcedit`](https://github.com/electron/rcedit).

Set `ELECTRON_ZIP` and `RCEDIT` to the paths of the two files. Then type `python build/package_windows.py`. The script writes the installer to `dist/KurzFiler-windows-x64-setup.exe`.

To start the application from the source code, install Electron. Then type `electron app`.

### Tests

The tests compare the results of this application with the results of the original KurzFiler. The test harness `test/Ref.java` operates the original KurzFiler classes without a user interface. The script `difftest.js` compares their output with the output of this application. Where possible, it compares the files byte by byte.

Twenty tests do not use the original KurzFiler. `programtest.js` does tests of the program parameters. `editortest.js` operates the program editor in a web browser. `keymaptest.js` does tests of the keymap functions. `keymapeditortest.js` operates the keymap editor in a web browser. `copytest.js` does tests of the copy function. `twofilestest.js` operates two files side by side in a web browser. `sampletest.js` does tests of the sample functions. `sampleeditortest.js` operates the sample editor in a web browser. `setuptest.js` does tests of the setup functions. `setupeditortest.js` operates the setup editor in a web browser. `librarytest.js` does tests of the library functions. `librarypaneltest.js` operates the library in a web browser. `platformtest.js` does tests of the differences between macOS and Windows. `windowstest.js` operates the installed application on a Windows computer. `livetest.js`, `livepaneltest.js`, `synthtest.js` and `sendtest.js` do tests of the MIDI connection with a simulated K2000 (`fake-k2000.js`). `enginetest.js` does tests of the sound engine. `engineapptest.js` does the same in the application. These two tests need the ROM files of a K2000. Without them, `enginetest.js` does only its first part. To examine your files with `editortest.js`, type a folder for screenshots after its name. Then type the names of the files.

```sh
node test/programtest.js
node test/livetest.js
node test/keymaptest.js
node test/copytest.js
node test/sampletest.js
node test/setuptest.js
node test/librarytest.js
node test/platformtest.js
node test/enginetest.js path/to/roms
c++ -std=c++17 -O2 -Iengine/src test/chiptest.cpp engine/src/calvin/calvin.cpp -o chiptest && ./chiptest # a C++ compiler is necessary
node test/engineapptest.js path/to/electron path/to/roms # Playwright for Node is necessary
node test/editortest.js    # Playwright for Node is necessary
node test/keymapeditortest.js # Playwright for Node is necessary
node test/twofilestest.js  # Playwright for Node is necessary
node test/sampleeditortest.js # Playwright for Node is necessary
node test/setupeditortest.js # Playwright for Node is necessary
node test/librarypaneltest.js # Playwright for Node is necessary
node test/livepaneltest.js # Playwright for Node is necessary
node test/listhearingtest.js # Playwright for Node is necessary
node test/synthtest.js     # Playwright for Node is necessary
node test/sendtest.js      # Playwright for Node is necessary
```

To do the other tests, type these commands:

```sh
git clone https://github.com/SpotlightKid/kurzfiler test/.work/kurzfiler   # original source code and test files
cp path/to/KurzFiler.jar test/.work/KurzFiler.jar                           # original 1.1d jar file
python3 test/make_audio.py
node test/difftest.js      # 63 comparisons with the original KurzFiler (a JDK is necessary)
node test/audiotest.js
python3 test/uitest.py     # Playwright is necessary
```

### Releases

The GitHub workflow `.github/workflows/release.yml` builds the DMG file on a macOS computer and the installer on a Windows computer. It also installs the Windows version and does `windowstest.js`. Then it publishes the release.

To make a release, do these steps:

1. Set the new version number in `app/package.json`.
2. Write the release text in `docs/release-notes/v<version>.md`. For example, `docs/release-notes/v2.11.1.md`.
3. Commit the changes and push them to `main`.
4. Make a tag with the same version number, and push it:

   ```sh
   git tag v2.11.1
   git push origin v2.11.1
   ```

The workflow builds the two files and publishes the release. It adds the SHA-256 checksums to the release text.

As an alternative to step 4, make the tag on the GitHub website:

1. Open the **Releases** page of the repository, and click **Draft a new release**.
2. Type the new tag, for example `v2.11.1`. Make sure that the target is `main`.
3. Click **Publish release**.

The workflow then adds the title, the release text and the two files to this release. The release does not have these files until the workflow is completed.

To build the files without a release, go to **Actions > Build and release > Run workflow**. Then the files are available as workflow artifacts. A pull request that changes the application also builds the Windows version.

### Differences from the original program

We made this application different from the original KurzFiler. These are the differences:

- **KurzFiler reads all the objects in a file.** Some files have many objects in one block. The original KurzFiler and KurzFiler for macOS 2.6.0 or earlier read only the first object of each block. If you saved such a file with one of these versions, the file lost the other objects. Get the initial file from your backup.
- **KurzFiler does not change a program that contains unknown data.** The original KurzFiler read the remaining data incorrectly. Then it could cause damage to the program when it changed the keymap numbers.
- **When you open a file, KurzFiler keeps the object numbers of the instrument.** In Fill mode, the original KurzFiler changed all the numbers. The first number was 200.
- **KurzFiler keeps the correct envelope offsets in samples with many root keys.** The original KurzFiler changed these offsets. This caused damage to K2600 samples.
- **KurzFiler keeps names from `.k26` files that are longer than 16 characters.** KurzFiler makes these names shorter only when you save a file for the K2000.
- **Compact Keymap keeps the object numbers. It does not mix mono samples and stereo samples.** The original KurzFiler used sample ID 1000 for each new sample.
- **When you delete an object with its dependants, KurzFiler removes only the keymaps and samples that no other object uses.**
- **Fill mode changes only the numbers of programs, keymaps and samples.** Setups and studios keep their numbers. A K2000 setup gets the new numbers of its programs.

## License and credits

Copyright © 2026 leonardolopezchavira.

This program is free software. The **GNU General Public License, version 3**, or (at your option) a later version, applies to it. Under the terms of this license, you can distribute the program again and you can change it. Refer to the [LICENSE](LICENSE) file.

This program comes from [KurzFiler](https://github.com/SpotlightKid/kurzfiler), © 2001–2008 Marc Halbrügge and Sven Thoennissen. The original KurzFiler has the GNU GPL version 2 or (at your option) a later version. Because of the "or a later version" clause, you can distribute this version under GPLv3.

The sound engine comes from [K2000 Reborn](https://github.com/rommix0/kurzweil-k2000-reborn). The **GNU Affero General Public License, version 3**, applies to the folder [engine](engine) and to the file `app/k2.wasm`, which we make from this folder. Refer to [engine/LICENSE](engine/LICENSE).

Kurzweil, K2000, K2500 and K2600 are trademarks of their owners. This project has no relation with these owners.
