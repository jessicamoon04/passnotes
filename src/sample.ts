export const SAMPLE_NOTES = `BIOLOGY: CELL RESPIRATION (Week 6)

Respiration is how cells release energy from food. It is NOT the same as breathing. Breathing moves air in and out of the lungs; respiration is a set of chemical reactions inside every living cell.

Aerobic respiration (needs oxygen)
glucose + oxygen -> carbon dioxide + water + energy (ATP)
C6H12O6 + 6O2 -> 6CO2 + 6H2O

Stage 1: Glycolysis
- Happens in the cytoplasm
- One glucose (6 carbons) is split into two pyruvate (3 carbons each)
- Net gain of 2 ATP and 2 reduced NAD
- Does not need oxygen, so it happens in both types of respiration

Stage 2: Link reaction
- Happens in the matrix of the mitochondria
- Pyruvate loses a carbon as CO2 and joins coenzyme A to make acetyl CoA

Stage 3: Krebs cycle
- Also in the matrix
- Each turn releases 2 CO2, 1 ATP, 3 reduced NAD and 1 reduced FAD
- The cycle turns twice for each glucose. Lecturer said people always forget this in the exam!

Stage 4: Electron transport chain
- On the inner membrane, which is folded into cristae to give a larger surface area
- Electrons pass along carriers and the energy pumps protons across the membrane
- Protons flow back through ATP synthase, which makes most of the ATP
- Oxygen is the final electron acceptor and forms water. Without it the whole chain stops

Anaerobic respiration (no oxygen)
- Animals: pyruvate becomes lactate. Causes muscle fatigue during hard exercise
- Yeast and plants: pyruvate becomes ethanol and CO2. Used in baking and brewing
- Only 2 ATP per glucose, because only glycolysis is working
- The point of making lactate or ethanol is to recycle NAD so glycolysis can continue

Oxygen debt: after exercise you keep breathing hard because extra oxygen is needed to break down the lactate, mostly in the liver.

Practical: measuring respiration rate
Use a respirometer with germinating seeds. Soda lime absorbs the CO2, so any drop in volume is caused by oxygen being used. Set up a control tube with boiled seeds or glass beads of the same volume. Keep the temperature constant with a water bath, because gas volume changes with temperature.

Factors that change the rate
1. Temperature: rises up to an optimum, then enzymes denature
2. Glucose concentration: more substrate until enzymes are saturated
3. Oxygen availability
4. Type of cell: muscle and liver cells contain many more mitochondria

Likely exam questions
Q: Why does the Krebs cycle stop without oxygen, even though it does not use oxygen directly?
A: Reduced NAD cannot pass on its electrons, so there is no NAD left to accept hydrogen in the cycle.
Q: Why is ATP better than glucose as an immediate energy source?
A: It releases energy in small, manageable amounts, in a single quick reaction, and it is soluble so it moves easily inside the cell.
Q: Explain why cyanide is deadly.
A: It blocks the last carrier in the electron transport chain, so ATP production collapses.

To do before Thursday: draw and label a mitochondrion, finish worksheet 3, read pages 112 to 119. Quiz covers this and last week's enzymes topic.
`;

/** Random letters barely compress, so this packs to about 10 KB: far heavier than one ordinary class. Always the same text. */
export function heavyPack(): string {
  const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  let state = 2026, text = '';
  for (let i = 0; i < 13_300; i++) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    text += letters[state >>> 26];
  }
  return text;
}
