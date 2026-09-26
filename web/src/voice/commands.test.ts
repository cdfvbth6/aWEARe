import { describe, expect, it } from 'vitest';
import { el } from '../i18n/el';
import { en } from '../i18n/en';
import { matchCommand, matchNumber, normalize } from './commands';
import type { Command } from './types';

describe('normalize', () => {
  it('strips accents, case, punctuation and final sigma', () => {
    expect(normalize('  Επανάλαβε!! ')).toBe('επαναλαβε');
    expect(normalize('Τέλος.')).toBe('τελοσ');
    expect(normalize('ΌΧΙ, λάθος')).toBe('οχι λαθοσ');
  });
});

describe('matchCommand', () => {
  const all = ['end', 'call', 'repeat', 'help', 'stop', 'slower', 'faster', 'no', 'yes', 'next', 'shoot'] as const;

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

  it('in a noisy room, a command followed by other voices still counts', () => {
    expect(matchCommand(['ναι και μετά πάμε για φαγητό όλοι μαζί'], el.commands, all, true)).toBe('yes');
    expect(matchCommand(['ντύνομαι για το τέλος της εβδομάδας'], el.commands, all, true)).toBeNull();
    // Where the user says content, a long answer is never a command.
    expect(matchCommand(['γρήγορα γιατί έχω δουλειά σε λίγο'], el.commands, all)).toBeNull();
  });

  it('"επανάληψη" works anywhere in a noisy utterance, "τέλος" only at its start', () => {
    expect(matchCommand(['μισό λεπτό ρε παιδιά επανάληψη σε παρακαλώ'], el.commands, all, true)).toBe('repeat');
    expect(matchCommand(['ντύνομαι για το τέλος της εβδομάδας'], el.commands, ['end'], true)).toBeNull();
    // Where the user says content, not even "επανάληψη" inside a long answer.
    expect(matchCommand(['μισό λεπτό ρε παιδιά επανάληψη σε παρακαλώ'], el.commands, all)).toBeNull();
  });

  it('common occasions are not commands', () => {
    for (const occasion of ['βραδινή έξοδος', 'δουλειά', 'γάμος', 'γυμναστήριο', 'ραντεβού', 'βιντεοκλήση']) {
      expect(matchCommand([occasion], el.commands, all)).toBeNull();
    }
    for (const occasion of ['night out', 'work', 'wedding', 'gym', 'date', 'video call']) {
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

describe('call command', () => {
  const all = Object.keys(el.commands) as Command[];
  const order: Command[] = ['end', 'call', 'repeat', 'help'];

  it('asks for a person in Greek and English', () => {
    expect(matchCommand(['θέλω άνθρωπο'], el.commands, all)).toBe('call');
    expect(matchCommand(['εθελοντής'], el.commands, all)).toBe('call');
    expect(matchCommand(['I want a human'], en.commands, all)).toBe('call');
  });

  it('"βρες τον λεκέ" is the stain command', () => {
    expect(matchCommand(['βρες τον λεκέ'], el.commands, all)).toBe('stain');
    expect(matchCommand(['find the stain'], en.commands, all)).toBe('stain');
  });

  it('wins over "βοήθεια" when a person is asked for', () => {
    expect(matchCommand(['βοήθεια από άνθρωπο'], el.commands, order)).toBe('call');
    expect(matchCommand(['βοήθεια'], el.commands, order)).toBe('help');
  });
});

describe('matchNumber', () => {
  it('understands ordinals, feminine ones too, and digits as STT writes them', () => {
    expect(matchNumber(['γύρνα στο τρίτο'], el.numbers)).toBe(3);
    expect(matchNumber(['ρούχο τρία'], el.numbers)).toBe(3);
    expect(matchNumber(['η δεύτερη'], el.numbers)).toBe(2);
    expect(matchNumber(['το 3ο ρούχο'], el.numbers)).toBe(3);
    expect(matchNumber(['12'], el.numbers)).toBe(12);
    expect(matchNumber(['the third one'], en.numbers)).toBe(3);
  });

  it('takes a cardinal only after a prefix', () => {
    expect(matchNumber(['νούμερο τρία'], el.numbers)).toBe(3);
    expect(matchNumber(['number four'], en.numbers)).toBe(4);
    expect(matchNumber(['βρες ένα τζιν'], el.numbers)).toBeNull();
  });

  it('ignores long utterances and zero', () => {
    expect(matchNumber(['θέλω να πάω στο τρίτο ρούχο τώρα αμέσως'], el.numbers)).toBeNull();
    expect(matchNumber(['0'], el.numbers)).toBeNull();
  });
});
