import { afterEach, describe, expect, test } from 'bun:test'

import { encode } from 'js-base64'

import * as cloud from '@/app/cloud/integration'
import * as cloudStorage from '@/app/cloud/integration/storage'
import * as hanzo from '@/app/hanzo/cloud'
import { resetHanzoSessionForTests, useHostSession } from '@/app/hanzo/cloud/session'
import * as hanzoStorage from '@/app/hanzo/cloud/storage'
import * as cloudComponents from '@/components/cloud/integration'
import * as hanzoComponents from '@/components/hanzo/cloud'

// Hanzo's build swaps these modules in for OpenPencil Cloud's, so they must type as them.
const hanzoServices: typeof cloud = hanzo
const hanzoProviders: typeof cloudStorage = hanzoStorage

const token = `e30.${encode(JSON.stringify({ sub: 'u', name: 'ada', orgs: [{ org: 'acme', role: 'owner' }] }), true)}.x`

describe('Hanzo’s build', () => {
  afterEach(() => resetHanzoSessionForTests())

  test('offers every name the app imports from Cloud', () => {
    expect(Object.keys(hanzo).sort()).toEqual(Object.keys(cloud).sort())
    expect(Object.keys(hanzoStorage).sort()).toEqual(Object.keys(cloudStorage).sort())
    expect(Object.keys(hanzoComponents).sort()).toEqual(Object.keys(cloudComponents).sort())
  })

  test('saves to each organization, under the provider that keeps its files', async () => {
    useHostSession({ token })
    const [destination] = await hanzoServices.cloudSaveDestinations()
    expect(destination).toMatchObject({
      label: 'acme',
      location: { profileId: 'hanzo', containerId: 'acme' }
    })
    expect(hanzoProviders.CLOUD_STORAGE_PROVIDERS.map(({ id }) => id)).toEqual([
      destination?.location.providerId ?? ''
    ])
  })

  test('offers nowhere to save while signed out', async () => {
    useHostSession({})
    expect(await hanzoServices.cloudSaveDestinations()).toEqual([])
  })
})
