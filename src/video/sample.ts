import sampleJson from '../../examples/video/sample.project.json';
import neutralStyleJson from '../../examples/video/styles/neutral.style.json';
import { parseProject, parseStyle } from '../../lib/video/index';
import type { StylePreset, VideoProject } from '../../lib/video/types';

function readSample(): VideoProject {
  const parsed = parseProject(sampleJson);
  if (!parsed.ok) throw new Error(parsed.errors.join('\n'));
  return parsed.project;
}

function readNeutral(): StylePreset {
  const parsed = parseStyle(neutralStyleJson);
  if (!parsed.ok) throw new Error(parsed.errors.join('\n'));
  return parsed.style;
}

export const sampleProject: VideoProject = readSample();
export const neutralStyle: StylePreset = readNeutral();
