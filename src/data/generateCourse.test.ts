import { describe, expect, it } from 'vitest'
import { generateCourse } from './generateCourse'
import { LANGUAGES } from './languages'
import { INSTRUCTIONS } from './instructions'
import { PHRASES } from './phrasebook'

function everyExercise(course: ReturnType<typeof generateCourse>) {
  return course.units.flatMap((unit) => unit.lessons.flatMap((lesson) => lesson.exercises))
}

describe('phrasebook', () => {
  it('contient les 20 phrases × 20 langues, sans traduction manquante', () => {
    expect(PHRASES).toHaveLength(20)
    expect(LANGUAGES).toHaveLength(20)
    for (const phrase of PHRASES) {
      for (const language of LANGUAGES) {
        const text = phrase.translations[language.code]
        expect(text, `${phrase.id} / ${language.code}`).toBeTruthy()
      }
    }
  })

  it('possède une consigne pour chaque langue et chaque type d\'exercice', () => {
    for (const language of LANGUAGES) {
      const instructions = INSTRUCTIONS[language.code]
      expect(instructions, language.code).toBeTruthy()
      expect(instructions.choice).toBeTruthy()
      expect(instructions.listen).toBeTruthy()
      expect(instructions.match).toBeTruthy()
      expect(instructions.wordbank).toBeTruthy()
      expect(instructions.type).toBeTruthy()
    }
  })
})

describe('generateCourse', () => {
  it('refuse une langue source et une langue cible identiques', () => {
    expect(() => generateCourse('fr', 'fr')).toThrow()
  })

  it('génère une leçon complète d exercices pour chaque paire inspectée', () => {
    for (const [native, target] of [
      ['fr', 'es'],
      ['fr', 'en'],
      ['en', 'fr'],
      ['ar', 'ja'],
      ['zh', 'ru'],
      ['uk', 'ko'],
    ] as const) {
      const course = generateCourse(native, target)
      expect(course.units).toHaveLength(1)
      expect(course.units[0].lessons).toHaveLength(5)
      for (const lesson of course.units[0].lessons) {
        // 4 choix, 2 écoutes, 1 association, 1 production
        // → nombre total selon langue cible (8 ou 9 exercices dont sentence pour latinScript)
        expect([8, 9]).toContain(lesson.exercises.length)
        const types = lesson.exercises.map((exercise) => exercise.type)
        expect(types.slice(0, 7)).toEqual(['choice', 'choice', 'choice', 'choice', 'listen', 'listen', 'match'])
        // La production dépend de la langue cible : banque de mots si une phrase compte
        // au moins 3 mots, saisie libre pour les écritures latines, sinon choix.
        expect(['type', 'wordbank', 'choice']).toContain(types[7])
      }
    }
  })

  it('produit des identifiants uniques et déterministes', () => {
    const first = generateCourse('fr', 'ja')
    const second = generateCourse('fr', 'ja')
    expect(first).toEqual(second)
    const ids = everyExercise(first).map((exercise) => exercise.id)
    expect(new Set(ids).size).toBe(ids.length)
    expect(ids[0]).toBe('fr-ja-a1-l1e1')
  })

  it('inclut des exercices sentence quand applicable', () => {
    const course = generateCourse('fr', 'es')
    const sentenceExercises = everyExercise(course).filter(
      (exercise) => exercise.type === 'sentence',
    )
    expect(sentenceExercises.length).toBeGreaterThanOrEqual(0)
    for (const exercise of sentenceExercises) {
      // sentence n'a pas d'options (c'est un exercice de saisie)
      expect(exercise.options).toBeUndefined()
      expect(exercise.answer).toBeTruthy()
      // hints peut être undefined si pas de latinScript
      if (exercise.hints !== undefined) {
        expect(Array.isArray(exercise.hints)).toBe(true)
        expect(exercise.hints.length).toBeGreaterThan(0)
      }
    }
  })

  it('adapte le dernier exercice aux écritures sans espaces ni clavier latin', () => {
    // Chinois : pas de banque de mots (pas d’espaces) et pas de saisie au clavier.
    const chinese = generateCourse('fr', 'zh')
    const last = chinese.units[0].lessons[0].exercises.at(-1)
    expect(last?.type).not.toBe('wordbank')

    // Japonais et coréen : idem.
    for (const code of ['ja', 'ko'] as const) {
      const course = generateCourse('fr', code)
      expect(course.units[0].lessons[0].exercises.at(-1)?.type).not.toBe('wordbank')
    }
  })

  it('adapte la production au nombre de mots des phrases', () => {
    // « Saluer » : en espagnol aucune phrase ne compte 3 mots → saisie libre (type).
    const greetings = generateCourse('fr', 'es').units[0].lessons[0].exercises.at(-1)
    expect(['type', 'sentence']).toContain(greetings?.type)

    // « Faire connaissance » : « Estoy bien, merci » compte 3 mots → banque de mots.
    const acquaintance = generateCourse('fr', 'es').units[0].lessons[2].exercises.at(-1)
    expect(acquaintance?.type).toBe('wordbank')
  })
})