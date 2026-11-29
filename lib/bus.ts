"use client";
// The one bridge between the page and the 3D stage. The stage reads it every frame; nothing re-renders.
export const scene = {
  panel: 0, // 0 = reading the page, 1 = a panel is open (the bust steps aside)
  activity: 0, // 0..1: a call is streaming, the orbits quicken
  pulse: 0, // set to 1 to make the gold catch the light once; decays in the stage
  progress: 0, // 0..1 scroll through the four chapters
  page: 0, // 0..4: the slide in view; 4 = the engine page after the four slides
  mx: 0, // pointer, -1..1
  my: 0,
  turn: 0, // each gallery pick adds one half-turn of the turntable
};
export const pulse = () => { scene.pulse = 1; };

/** Screen positions of the three host orbs, written by the stage for the HTML signatures. */
export const orbLabels: { x: number; y: number; o: number }[] = [
  { x: 0, y: 0, o: 0 }, { x: 0, y: 0, o: 0 }, { x: 0, y: 0, o: 0 },
];
