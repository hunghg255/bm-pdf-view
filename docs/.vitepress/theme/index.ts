import DefaultTheme from 'vitepress/theme';
import type { Theme } from 'vitepress';
import Playground from './components/Playground.vue';
import DeviceBench from './components/DeviceBench.vue';
import RegistryTable from './components/RegistryTable.vue';
import EntryPointsTable from './components/EntryPointsTable.vue';
import './style.css';

export default {
  extends: DefaultTheme,
  enhanceApp({ app }) {
    app.component('Playground', Playground);
    app.component('DeviceBench', DeviceBench);
    app.component('RegistryTable', RegistryTable);
    app.component('EntryPointsTable', EntryPointsTable);
  },
} satisfies Theme;
