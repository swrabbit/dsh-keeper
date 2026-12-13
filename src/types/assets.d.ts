/** esbuild 以 `text` 载入 CSS，得到字符串。 */
declare module '*.css' {
  const content: string;
  export default content;
}
