# Terra Draw Storybook

**Storybook.js** is an open-source tool traditionally used for building UI components and pages in isolation. It streamlines the process of developing, testing, and documenting components by allowing developers to create "stories" — individual states of a component — outside of the main application.

We use Storybook because it allows for easy give many different Terra Draw functionality in isolation. Because Terra Draw is very configurable, Storybook lends itself to developing locally and also showing examples across different mapping libraries.

## Development

### Environment Variables

You can set environment variables, you can use a `.env` file. At the moment there are two environment variables, one for Google Maps and one for Mapbox. Your .env file would probably look something like this

```shell
GOOGLE_API_KEY=your-google-key-here
MAPBOX_ACCESS_TOKEN=your-mapbox-key-here
```

### Scripts

To run Storybook in development mode via the following command:

```shell
npm run storybook
```

You can run a build of Storybook like so:

```shell
npm run storybook:build
```

Finally you can run a series of smoke tests against the Storybook stories using:

```shell
npm run storybook:test
```

## CI

Storybook build and the smoke tests run on CI via GitHub Actions. This ensures that all stories can be built and also load without any error. These two practices in conjunction with broader CI steps help ensure that that Terra Draw is working as intended and regressions have not been introduced.

## Measuring rendering performance

Open **Rendering Performance** under any adapter. Choose a point count, the number of geometry updates per animation frame and whether those updates affect one point or distinct points. Let the map tiles load, click **Run 5 seconds** and keep the tab visible. Use **Stop** to end a run early.

- **Frame rate** measures animation callbacks per second. The browser and display can limit this rate.
- **p95 interval** is the 95th percentile of the time between callbacks, including deferred rendering and other browser work.
- **Mean burst** measures the synchronous time to generate and submit one frame's updates. Deferred rendering falls outside this measurement.
- **Updates** counts geometry updates submitted during the run. Faster runs submit more bursts in the same time.
