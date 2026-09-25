import { describe, expect, it } from 'vitest';
import { el } from '../i18n/el';
import { en } from '../i18n/en';
import { matchCommand, normalize } from './commands';

describe('normalize', () => {
  it('strips accents, case, punctuation and final sigma', () => {
    expect(normalize('  Επανάλαβε!! ')).toBe('επαναλαβε');
    expect(normalize('Τέλος.')).toBe('τελοσ');
    expect(normalize('ΌΧΙ, λάθος')).toBe('οχι λαθοσ');
  });
});

describe('matchCommand', () => {
  const all = ['end', 'repeat', 'help', 'stop', 'slower', 'faster', 'no', 'yes', 'next', 'shoot'] as const;

  it('matches Greek commands regardless of accents', () => {
    expect(matchCommand(['επαναλαβε'], el.commands, all)).toBe('repeat');
    expect(matchCommand(['Ναι.'], el.commands, all)).toBe('yes');
    expect(matchCommand(['όχι'], el.commands, all)).toBe('no');
    expect(matchCommand(['Τέλος'], el.commands, all)).toBe('end');
    expect(matchCommand(['το βρήκα'], el.commands, all)).toBe('next');
  });

  it('checks every STT alternative', () => {
    expect(matchCommand(['βοηθάει', 'βοήθεια'], el.commands, all)).toBe('help');
  });

  it('only returns allowed commands', () => {
    expect(matchCommand(['ναι'], el.commands, ['end', 'repeat', 'help'])).toBeNull();
  });

  it('ignores long utterances so an occasion is never taken as a command', () => {
    expect(matchCommand(['ραντεβού για το τέλος της εβδομάδας'], el.commands, all)).toBeNull();
  });

  it('common occasions are not commands', () => {
    for (const occasion of ['βραδινή έξοδος', 'δουλειά', 'γάμος', 'γυμναστήριο', 'ραντεβού']) {
      expect(matchCommand([occasion], el.commands, all)).toBeNull();
    }
    for (const occasion of ['night out', 'work', 'wedding', 'gym', 'date']) {
      expect(matchCommand([occasion], en.commands, all)).toBeNull();
    }
  });

  it('matches whole words only', () => {
    expect(matchCommand(['ναιλον'], el.commands, all)).toBeNull();
  });

  it('works in English', () => {
    expect(matchCommand(['Yes please'], en.commands, all)).toBe('yes');
    expect(matchCommand(['say that again'], en.commands, all)).toBe('repeat');
  });

  it('speech controls in both languages', () => {
    expect(matchCommand(['Πιο αργά!'], el.commands, all)).toBe('slower');
    expect(matchCommand(['πιο γρήγορα'], el.commands, all)).toBe('faster');
    expect(matchCommand(['σταμάτα'], el.commands, all)).toBe('stop');
    expect(matchCommand(['slow down'], en.commands, all)).toBe('slower');
    expect(matchCommand(['be quiet'], en.commands, all)).toBe('stop');
  });
});
