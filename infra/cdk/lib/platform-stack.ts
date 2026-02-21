import * as cdk from "aws-cdk-lib";
import { Construct } from "constructs";
import { NetworkingStack } from "./networking-stack";
import { DatabaseStack } from "./database-stack";
import { ComputeStack } from "./compute-stack";

export class PlatformStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props?: cdk.StackProps) {
    super(scope, id, props);

    const networking = new NetworkingStack(this, "Networking");
    const database = new DatabaseStack(this, "Database", {
      vpc: networking.vpc,
    });
    const compute = new ComputeStack(this, "Compute", {
      vpc: networking.vpc,
    });
  }
}
