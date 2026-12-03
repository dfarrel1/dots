export async function readConfig(path: string): Promise<Config> {
  try {
    return JSON.parse(await fs.readFile(path, 'utf8'));
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
      return defaultConfig();
    }
    throw new Error(`${path}: ${(err as Error).message}; fix the JSON or delete the file to use defaults`);
  }
}
