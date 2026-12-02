// The wire schema is supplied by an MCP server. Only render constraints that
// we can also enforce when converting the answer back into structured content.
export type ElicitationField = {
  key: string;
  label: string;
  description?: string;
  required: boolean;
  type: "string" | "integer" | "number" | "boolean";
  options?: string[];
};
export type Elicitation = {
  id: string;
  server: string;
  message: string;
  url?: string;
  fields: ElicitationField[];
};

export function parseElicitation(id: string, params: any): Elicitation {
  if (
    typeof id !== "string" ||
    !id ||
    id.length > 200 ||
    typeof params?.serverName !== "string" ||
    !params.serverName ||
    params.serverName.length > 200 ||
    typeof params.message !== "string" ||
    !params.message.trim() ||
    params.message.length > 8000
  )
    throw Error("Invalid MCP request");
  if (JSON.stringify(params).length > 64000) throw Error("Oversized MCP request");
  const card: Elicitation = {
    id,
    server: params.serverName,
    message: params.message,
    fields: [],
  };
  if (params.mode === "url") {
    const url = new URL(params.url);
    if (
      !["https:", "http:"].includes(url.protocol) ||
      url.username ||
      url.password ||
      url.href.length > 8192
    )
      throw Error("Unsupported MCP URL");
    return { ...card, url: url.href };
  }
  const schema = params.requestedSchema;
  if (
    !["form", "openai/form", "openaiForm"].includes(params.mode) ||
    schema?.type !== "object" ||
    !schema.properties ||
    typeof schema.properties !== "object" ||
    Array.isArray(schema.properties) ||
    Object.keys(schema).some(
      (k) =>
        ![
          "type",
          "properties",
          "required",
          "additionalProperties",
          "$schema",
          "title",
          "description",
        ].includes(k),
    )
  )
    throw Error("Unsupported MCP form");
  const required = schema.required ?? [];
  const entries = Object.entries(schema.properties);
  if (
    entries.length > 20 ||
    !Array.isArray(required) ||
    required.some(
      (k) => typeof k !== "string" || !Object.hasOwn(schema.properties, k),
    )
  )
    throw Error("Invalid MCP fields");
  for (const [key, value] of entries) {
    const f = value as Record<string, any>;
    if (
      !key ||
      key.length > 200 ||
      !f ||
      !["string", "number", "integer", "boolean"].includes(f.type) ||
      Object.keys(f).some(
        (k) => f[k] != null && !["type", "title", "description", "enum", "default"].includes(k),
      ) ||
      (f.title != null && typeof f.title !== "string") ||
      (f.description != null && typeof f.description !== "string") ||
      (f.enum != null &&
        (f.type !== "string" ||
          !Array.isArray(f.enum) ||
          !f.enum.length ||
          f.enum.length > 100 ||
          f.enum.some((x: unknown) => typeof x !== "string" || !x)))
    )
      throw Error("Unsupported MCP field");
    card.fields.push({
      key,
      label: f.title || key,
      description: f.description,
      required: required.includes(key),
      type: f.type,
      options: f.enum,
    });
  }
  return card;
}

export function elicitationResult(card: Elicitation, answers: unknown) {
  if (!Array.isArray(answers)) throw Error("Invalid MCP response");
  const [action, ...values] = answers;
  if ((action === "decline" || action === "cancel") && !values.length)
    return { action };
  if (action !== "accept" || values.length !== card.fields.length)
    throw Error("Invalid MCP response");
  if (card.url) return { action };
  const content: Record<string, string | boolean | number> =
    Object.create(null);
  card.fields.forEach((f, i) => {
    const v = values[i];
    if (typeof v !== "string" || v.length > 4000)
      throw Error("Invalid MCP answer");
    if (!v && !f.required) return;
    if (!v || (f.options && !f.options.includes(v)))
      throw Error("请选择或填写有效值");
    if (f.type === "boolean") {
      if (!["true", "false"].includes(v)) throw Error("请选择是或否");
      content[f.key] = v === "true";
    } else if (f.type === "string") content[f.key] = v;
    else {
      const n = Number(v);
      if (
        !v.trim() ||
        !Number.isFinite(n) ||
        (f.type === "integer" && !Number.isSafeInteger(n))
      )
        throw Error("请输入有效数字");
      content[f.key] = n;
    }
  });
  return { action, content };
}
