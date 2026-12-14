import { memo } from "react";
import { Handle, Position, type NodeProps } from "@xyflow/react";
import { kindPrefix, type BoardNode } from "./model";

export type BuildNodeData = {
  kind: BoardNode["kind"];
  label: string;
  extras: string[];
};

function BuildNodeInner({ data, selected }: NodeProps) {
  const d = data as BuildNodeData;
  const isText = d.kind === "text";
  return (
    <article className={isText ? "text-slip" : `entity-card${selected ? " is-on" : ""}`}>
      <Handle type="target" position={Position.Left} id="left" style={{ opacity: 0.55, width: 8, height: 8 }} />
      <Handle type="source" position={Position.Right} id="right" style={{ opacity: 0.55, width: 8, height: 8 }} />
      {!isText && <p className="prefix">{kindPrefix(d.kind)}</p>}
      <p className="node-label">{d.label}</p>
      {d.extras?.length > 0 && (
        <ul className="extras">
          {d.extras.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      )}
    </article>
  );
}

export const BuildNode = memo(BuildNodeInner);
