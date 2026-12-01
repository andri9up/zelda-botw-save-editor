import { mapHash, parseMapHash } from './route'

describe('map deep links', () => {
  it('parses the map route with and without focus', () => {
    expect(parseMapHash('#/map')).toEqual({ focus: null })
    expect(parseMapHash('#map')).toEqual({ focus: null })
    expect(parseMapHash('#/map?focus=Location_Kakariko')).toEqual({ focus: 'Location_Kakariko' })
    expect(parseMapHash('#/map?focus=')).toEqual({ focus: null })
    expect(parseMapHash('#/map?x=1&focus=MainField_Npc_HiddenKorokGround_1234')).toEqual({ focus: 'MainField_Npc_HiddenKorokGround_1234' })
  })

  it('ignores other routes', () => {
    expect(parseMapHash('')).toBeNull()
    expect(parseMapHash('#/edit')).toBeNull()
    expect(parseMapHash('#/maps')).toBeNull()
  })

  it('round-trips ids with special characters', () => {
    const id = 'lynel-3 & co?'
    expect(mapHash({ focus: id })).toBe('#/map?focus=lynel-3%20%26%20co%3F')
    expect(parseMapHash(mapHash({ focus: id }))).toEqual({ focus: id })
    expect(mapHash()).toBe('#/map')
  })
})
