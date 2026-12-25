import { createRoot } from 'react-dom/client';
import { ArtisPage, SceneArtisPage } from './artis';
import '@galacean/design-system-ui/styles.css';
import './main.less';

const rootElement = document.getElementById('root');

if (!rootElement) {
  throw new Error('Root element not found');
}

const mode = new URLSearchParams(window.location.search).get('mode');
const isSceneMode = mode === 'scene';

document.title = isSceneMode ? 'SceneArtis' : 'Artis';

const content = isSceneMode ? <SceneArtisPage /> : <ArtisPage />;

createRoot(rootElement).render(content);
