import { test } from 'node:test'
import assert from 'node:assert/strict'
import { findDataSource } from './data-source'

test('findDataSource picks the named data source from a database with several', () => {
  const source = findDataSource(
    [
      { id: 'a', name: 'Itineraries' },
      { id: 'b', name: 'Waypoints' },
    ],
    'Waypoints'
  )

  assert.equal(source.id, 'b')
})

test('findDataSource returns the only data source when no name is given', () => {
  const source = findDataSource([{ id: 'a', name: 'Blog' }])

  assert.equal(source.id, 'a')
})

test('findDataSource names the available data sources when the wanted one is missing', () => {
  assert.throws(
    () => findDataSource([{ id: 'a', name: 'Itineraries' }], 'Waypoints'),
    {
      message: 'Expected one named "Waypoints" data source, found: Itineraries',
    }
  )
})

test('findDataSource refuses to guess between several data sources', () => {
  assert.throws(
    () =>
      findDataSource([
        { id: 'a', name: 'Itineraries' },
        { id: 'b', name: 'Waypoints' },
      ]),
    {
      message:
        'Expected exactly one data source, found: Itineraries, Waypoints',
    }
  )
})
