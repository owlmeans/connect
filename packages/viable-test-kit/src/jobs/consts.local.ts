/** What the jobs part needs the broker's two settings for, said where one is missing. */
export const TEST_JOBS_NEEDS = Object.freeze({
  url: 'the project has no broker for its jobs',
  prefix: 'jobs run against a test stack, whose worker consumes under its prefix',
})
