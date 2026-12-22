export type DataSourceRef = { id: string; name: string }

/**
 * Picks a database's data source by name. The name may only be omitted when the
 * database has a single one, since Notion's order says nothing about which is which.
 */
export function findDataSource(
  dataSources: DataSourceRef[],
  name?: string
): DataSourceRef {
  const matches = name
    ? dataSources.filter((source) => source.name === name)
    : dataSources

  if (matches.length !== 1) {
    const wanted = name ? `one named "${name}"` : 'exactly one'
    const found = dataSources.map((source) => source.name).join(', ') || 'none'
    throw new Error(`Expected ${wanted} data source, found: ${found}`)
  }

  return matches[0]
}
