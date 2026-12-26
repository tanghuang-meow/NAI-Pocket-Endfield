import { applyPalette, applySkin, readPalette } from './appearance.js';

// Bundled as a classic script at the end of <head>, before the body paints.
const root = document.documentElement;
root.dataset.efAccent = 'yellow'; root.dataset.efPaper = 'neutral';
root.dataset.efCut = 'tight'; root.dataset.efGround = 'plain';
root.dataset.efDensity = 'standard'; root.dataset.efMotion = 'calm';
applySkin(document);
applyPalette(root, readPalette(), matchMedia('(prefers-color-scheme: dark)').matches);
