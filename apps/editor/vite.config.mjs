import {defineConfig} from 'vite';
export default defineConfig({
  define: {'process.env.NODE_ENV': JSON.stringify('production')},
  build: {outDir: 'compiled', lib: {entry:'studio.tsx', name:'TownEditor', formats:['iife'], fileName:()=> 'studio.js'}}
});
