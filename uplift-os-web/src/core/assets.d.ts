/** Text assets are bundled as strings (see scripts/lib/bundle.mjs). */
declare module '*.css' {
  const text: string;
  export default text;
}
