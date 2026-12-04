const DEFAULT_COLOR = '#F5BC5A';

function luminance(hex) {
  const channels = [1, 3, 5].map(index => {
    const value = parseInt(hex.slice(index, index + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
}

export function calendarAccentStyle(color) {
  const accent = typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color.trim())
    ? color.trim() : DEFAULT_COLOR;
  const channels = [1,3,5].map(index=>parseInt(accent.slice(index,index+2),16));
  const [red,green,blue]=channels;
  // Keep the saved calendar color; only saturated blue action surfaces need a darker shade for white text.
  const isBlue=blue>red+18&&blue>green+8;
  if(isBlue){
    let action=accent;
    let factor=1;
    while(luminance(action)>.1833&&factor>.1){
      factor-=.04;
      action='#'+channels.map(c=>Math.round(c*factor).toString(16).padStart(2,'0')).join('');
    }
    return {'--calendar-color':accent,'--calendar-action-color':action,'--calendar-accent-ink':'#FFFFFF'};
  }
  const light = luminance(accent);
  const ink = luminance('#303030');
  const contrast = (Math.max(light, ink) + 0.05) / (Math.min(light, ink) + 0.05);
  const foreground = contrast >= 4.5 ? '#303030'
    : (light + 0.05) / 0.05 >= 4.5 ? '#000000' : '#FFFFFF';
  return { '--calendar-color': accent, '--calendar-accent-ink': foreground };
}
