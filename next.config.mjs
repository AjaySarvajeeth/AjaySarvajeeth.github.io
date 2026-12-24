const isGitHubActions = process.env.GITHUB_ACTIONS === "true";
const repository = process.env.GITHUB_REPOSITORY || "";
const repoName = repository.split("/")[1] || "";
const isUserOrOrgSite = repoName.endsWith(".github.io");
const basePath = isGitHubActions && !isUserOrOrgSite ? "/" + repoName : "";

/** @type {import("next").NextConfig} */
const nextConfig = {
  output: "export",
  trailingSlash: true,
  basePath: basePath,
  assetPrefix: basePath,
  images: {
    unoptimized: true
  }
};

/** @param {string} phase */
export default function config(phase) {
  return {
    ...nextConfig,
    // `next dev` keeps its own cache folder, so running `next build` while the dev
    // server is up can't delete the chunks it depends on (webpack "Caching failed" warnings).
    distDir: phase === "phase-development-server" ? ".next-dev" : ".next"
  };
}
