declare module "*.PNG" {
  const image: import("astro").ImageMetadata;
  export default image;
}
