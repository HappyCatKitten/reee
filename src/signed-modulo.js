// Some GLSL drivers return a floored remainder for signed %. Only
// use % on unsigned magnitudes, then restore the dividend's sign.
// A helper keeps expressions with side effects single-evaluation.
export function signedModulo(builder, node, type, output, a, b) {
  const code = builder.getCodeFromNode(node, type)
  const signed = builder.getType(type)
  const unsigned = builder.getType(builder.changeComponentType(type, 'uint'))
  code.code = `${signed} ${code.name}(${signed} x, ${signed} y) {
    return sign(x) * ${signed}(${unsigned}(abs(x)) % ${unsigned}(abs(y)));
  }`
  return builder.format(`${code.name}( ${a}, ${b} )`, type, output)
}
