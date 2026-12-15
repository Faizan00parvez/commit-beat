# CommitBeat

CommitBeat turns a 16-step contribution grid into a beat using sounds synthesized in your browser with the Web Audio API. Click a cell to cycle through five intensity levels, or drag across cells to paint. Choose a preset, adjust the tempo, and copy a share link to send your exact pattern.

## Run locally

No build step or dependencies are required. From this folder, run:

```sh
python -m http.server 8000
```

Then open [http://localhost:8000](http://localhost:8000). You can also serve the files with any static web server. Playback starts after you press **Play beat**; the browser may ask for permission to start audio.

Press **Space** to play or pause. The BPM and grid are encoded in the URL hash, so a copied share link restores the same beat.
