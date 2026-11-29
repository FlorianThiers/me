import { VideoWorkspace } from '../components/video/VideoWorkspace';

/** Alleen gebundeld via de dev-route. In een productiebuild rendert dit niets. */
export default function VideoPage() {
  if (!import.meta.env.DEV) return null;
  return <VideoWorkspace />;
}
