import { withGluestackUI } from '@gluestack/ui-next-adapter';

/** @type {import('next').NextConfig} */
const nextConfig = {
  transpilePackages: [],
};

export default withGluestackUI(nextConfig);
