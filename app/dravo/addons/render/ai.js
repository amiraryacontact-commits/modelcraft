/* SPDX-License-Identifier: Apache-2.0 */
/**
 * Dravo Render's part of Dravo AI (the package app/dravo/addons/render): what the AI is told about pictures and the tools that
 * set the place, the light and the camera and take them (render.js). The kernel takes them away when the feature stops.
 */
import { MOMENTS, QUALITY, SHAPES, SPOTS, WORLDS } from './engine.js';

export const RENDER_AI_PROMPT = `## Dravo Render (presentation pictures and videos)
Dravo Render puts the model, in its own scene, in a real place under the light of an hour and takes finished pictures and videos of it (path traced). The place is only for the picture: it is never part of the model or its file. "make a render / a presentation picture / a video / show it in the city" is this; "show it real" with no place is render_realistic.
- render_state: the place, light, camera, scenes, picture settings. Everything is in the model's metres, Z up, −Y is the front.
- render_set changes only what you give: place (${Object.keys(WORLDS).join(', ')}), the light by moment (${Object.keys(MOMENTS).join(', ')}) or hour, cloud, the side the sun comes from, brightness, and the picture's shape, long side and quality. It turns the place on.
- Choose what suits the building: a house: mountain or forest, afternoon or golden, position corner; a shop or an office: urban, dusk (lit windows); furniture or a product: blank, position corner, lens 50 to 70. A room: position inside, lens 18 to 24.
- render_camera: a position fitted to the model, or your own eye and target; lens in mm (24 wide, 35 usual, 70 close); save keeps it as a scene of the model. Set the picture's shape (render_set) before the position: the position is fitted to it.
- Look before you take it: viewport_snapshot shows the place, the light and the framing (without the path traced finish). Correct it, then render_picture. It saves a PNG to the user's computer: call it only when the user wants the file, once per picture.
- render_video follows a path (orbit, rise, scenes) and takes minutes (each frame is rendered): tell the user, and make it only when asked.`;

const P3 = { type: 'array', items: { type: 'number' }, minItems: 3, maxItems: 3 };
const PIC = {
  shape: { type: 'string', enum: Object.keys(SHAPES), description: 'Width : height; view is the screen\'s' }, long: { type: 'integer', minimum: 320, maximum: 4096, description: 'The long side, px (1920 usual, 3840 for print)' },
  quality: { type: 'string', enum: Object.keys(QUALITY), description: 'draft (seconds), good, best (minutes)' },
};
export function renderToolSchemas() {
  return [
    { name: 'render_state', description: 'Dravo Render as it is now: the place, the light (hour, sun height, clouds), the camera, the model\'s saved scenes, the picture and video settings, and whether one is being made.', input_schema: { type: 'object', properties: {} } },
    { name: 'render_set', description: 'Put the model in a place and set the light and the picture. Only what is given changes. Shown live at once.', input_schema: { type: 'object', properties: {
      place: { type: 'string', enum: Object.keys(WORLDS), description: 'blank is a plain studio, urban a city street, seaside a beach' }, moment: { type: 'string', enum: Object.keys(MOMENTS), description: 'The light of this moment of the day' },
      hour: { type: 'number', minimum: 0, maximum: 23.95, description: 'Or the clock hour, for the sun of the model\'s place and date' }, cloud: { type: 'number', minimum: 0, maximum: 1, description: '0 clear, 1 overcast' },
      follow: { type: 'boolean', description: 'true (usual): the sun is turned to light what the camera sees; false: it stands where it really is at that hour' }, turn: { type: 'number', minimum: -180, maximum: 180, description: 'Or turn the sun round the model by hand, clockwise, degrees' }, power: { type: 'number', minimum: 0, maximum: 2, description: 'Sun strength, 1 usual' }, exposure: { type: 'number', minimum: 0.4, maximum: 2.2, description: 'Brightness of the picture, 1 usual' }, ...PIC } } },
    { name: 'render_camera', description: 'The camera for the picture: a position fitted to the whole model, or an eye and a target; the lens; and a name to keep it as a scene of the model.', input_schema: { type: 'object', properties: {
      position: { type: 'string', enum: Object.keys(SPOTS), description: 'corner: front right, corner2: front left, drone and top: from above, inside: the middle of a room' }, eye: { ...P3, description: 'Where it stands, m' }, target: { ...P3, description: 'What it looks at, m' },
      lens: { type: 'number', minimum: 12, maximum: 135, description: 'mm' }, save: { type: 'string', minLength: 1, maxLength: 80, description: 'Keep the camera as a scene with this name' } } } },
    { name: 'render_picture', description: 'Take the finished picture of what the camera sees and save it to the user\'s computer as a PNG. Settings left out are the panel\'s.', input_schema: { type: 'object', properties: { ...PIC } } },
    { name: 'render_video', description: 'Make a video along a camera path and save it to the user\'s computer. Takes minutes: 24 rendered frames for each second.', input_schema: { type: 'object', properties: {
      path: { type: 'string', enum: ['orbit', 'rise', 'scenes'], description: 'orbit: round the model from where the camera is; rise: up to a drone\'s height; scenes: through the model\'s saved scenes' }, seconds: { type: 'number', minimum: 2, maximum: 30 }, ...PIC } } },
  ];
}
const LABELS = { render_state: 'Render: vəziyyət', render_set: 'Render: mühit və işıq', render_camera: 'Render: kamera', render_picture: 'Render: şəkil', render_video: 'Render: video' };

/** What the AI gave, checked: a wrong name is an answer it can correct, not a silent nothing. */
export function checkRender(i = {}) {
  const one = (k, list) => { if (i[k] != null && !list.includes(i[k])) throw new Error(`${k}: ${list.join(', ')}`); };
  one('place', Object.keys(WORLDS)); one('moment', Object.keys(MOMENTS)); one('position', Object.keys(SPOTS)); one('shape', Object.keys(SHAPES)); one('quality', Object.keys(QUALITY)); one('path', ['orbit', 'rise', 'scenes']);
  for (const k of ['eye', 'target']) if (i[k] != null && !(Array.isArray(i[k]) && i[k].length === 3 && i[k].every(Number.isFinite))) throw new Error(`${k}: [x, y, z], in metres`);
  for (const k of ['hour', 'cloud', 'turn', 'power', 'exposure', 'long', 'lens', 'seconds']) if (i[k] != null && !Number.isFinite(i[k])) throw new Error(`${k}: a number`);
  if (i.moment != null && i.hour != null) throw new Error('give moment or hour, not both');
  if (i.eye && i.target && Math.hypot(...i.eye.map((v, k) => v - i.target[k])) < 1e-3) throw new Error('eye and target are the same point');
  return i;
}

export function registerRenderAi(api, S) {
  api.ai.prompt.add(RENDER_AI_PROMPT, 41, { addon: 'render' });
  const run = {
    render_state: () => S.state(),
    render_set: async (i) => { await S.set(i); await S.open(); await S.start(); return S.state(); },
    render_camera: async (i) => { if (!Object.keys(i).length) throw new Error('give position, eye and target, lens or save'); const camera = S.look(i); await S.start(); return { camera, scenes: S.state().scenes }; },
    render_picture: (i) => S.savePicture(i),
    render_video: (i) => S.saveFilm(i),
  };
  const group = { render_state: 'read', render_set: 'project', render_camera: 'project', render_picture: 'project', render_video: 'project' };
  for (const s of renderToolSchemas()) {
    api.ai.tools.register({
      ...s, addon: 'render', group: group[s.name],
      label: () => api.t(`dravo.ai.tool.${s.name}`, {}, LABELS[s.name]),
      async run(input) { try { return { ok: true, ...(await run[s.name](checkRender(input || {}))) }; } catch (err) { return { ok: false, error: String(err?.message || err) }; } },
    });
  }
}
