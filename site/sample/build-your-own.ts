import { connect } from 'planchette';

const pad = await connect({
  app: 'Tilted page',
  layout: { orientation: 'landscape', gestures: ['tilt'], zones: [] },
});
pad.on('tilt', ({ steer }) => {
  document.body.style.rotate = `${steer * 10}deg`;
});
pad.on('status', (status) => { document.title = status; });
