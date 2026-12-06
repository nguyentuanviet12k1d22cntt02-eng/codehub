// The code highlighter's colors are made for a dark background; on the light theme, swap the pale ones
// for dark ones. Used by the studio code editor and by the student lesson page.
export const toLightPalette = (html: string) => html
    .replace(/color: #f8fafc;/g, 'color: #0f172a;')
    .replace(/color: #94a3b8;/g, 'color: #475569;')
    .replace(/color: #4ade80;/g, 'color: #15803d;')
    .replace(/color: #38bdf8;/g, 'color: #0369a1;')
    .replace(/color: #facc15;/g, 'color: #a16207;')
    .replace(/color: #f59e0b;/g, 'color: #b45309;');
