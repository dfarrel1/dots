function countErrors(lines) {
  let count = 0;
  for (const line of lines) {
    if (line.includes('ERROR')) {
      // increment count
      count++;
    }
  }
  return count;
}
