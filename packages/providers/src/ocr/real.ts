import { registerOcr } from '../factory';
import { openaiOcr } from './openai';

registerOcr('openai', () => openaiOcr);
