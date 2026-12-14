import { describe, expect, it } from 'vitest'
import { keepFolderMarks } from './folder-marks'

describe('keepFolderMarks', () => {
  it('leaves each game its own setup marks and brings every other setting', () => {
    const own = '[display]\n\tsetupDoneFor = "aaaa"\n\tsetupVisuals = "low"\n\tquest_completed = false\n'
    const incoming = '[display]\n\tsetupDoneFor = "bbbb"\n\tsetupVisuals = "ultra"\n\tquest_completed = true\n'
    expect(keepFolderMarks(incoming, own)).toBe('[display]\n\tsetupDoneFor = "aaaa"\n\tsetupVisuals = "ultra"\n\tquest_completed = true\n')
  })

  it('works on JSON and options.txt without breaking the list', () => {
    expect(keepFolderMarks('{\r\n  "welcomeShown": false\r\n}', '{\r\n  "welcomeShown": true,\r\n  "a": 1\r\n}')).toBe('{\r\n  "welcomeShown": true\r\n}')
    expect(keepFolderMarks('onboardAccessibility:true\nfov:1.0', 'onboardAccessibility:false\nfov:0.0')).toBe('onboardAccessibility:false\nfov:1.0')
  })

  it('never drops a mark the arriving file has no line for, and keeps repeated names apart', () => {
    expect(keepFolderMarks('a = 1\n', 'setupDone = true\n')).toBe('setupDone = true\n')
    expect(keepFolderMarks('[a]\nsetupDone = 0\n[b]\nsetupDone = 0', '[a]\nsetupDone = 1\n[b]\nsetupDone = 2')).toBe('[a]\nsetupDone = 1\n[b]\nsetupDone = 2')
  })
})
