export const modelLabel = (name: string, displayName?: string) => {
  const match = /^gpt-(\d+(?:\.\d+)?)-(sol|astra|luna|terra)$/i.exec(name);
  return match
    ? match[1] +
        " " +
        match[2][0].toUpperCase() +
        match[2].slice(1).toLowerCase()
    : displayName || name;
};
