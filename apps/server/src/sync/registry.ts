import { retainerCommands } from '../domain/retainer';
import type { CommandRegistry } from './engine';

export const registry: CommandRegistry = {
  ...retainerCommands,
};
