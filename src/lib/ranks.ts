export function assignRanks<T extends { rank: number; totalScore: number }>(items: T[]) {
  let currentRank = 1

  items.forEach((item, index) => {
    if (index > 0 && items[index - 1].totalScore !== item.totalScore) {
      currentRank = index + 1
    }
    item.rank = currentRank
  })

  return items
}
