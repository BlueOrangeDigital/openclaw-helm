import * as cdk from "aws-cdk-lib";
import * as ecs from "aws-cdk-lib/aws-ecs";
import * as ec2 from "aws-cdk-lib/aws-ec2";
import * as sqs from "aws-cdk-lib/aws-sqs";
import * as sns from "aws-cdk-lib/aws-sns";
import { Construct } from "constructs";

export interface ComputeStackProps extends cdk.StackProps {
  vpc: ec2.Vpc;
}

export class ComputeStack extends cdk.Stack {
  public readonly cluster: ecs.Cluster;

  constructor(scope: Construct, id: string, props: ComputeStackProps) {
    super(scope, id, props);

    // ECS Cluster
    this.cluster = new ecs.Cluster(this, "HelmCluster", { vpc: props.vpc });

    // SQS Queues
    const dlq = new sqs.Queue(this, "AgentDLQ", {
      queueName: "helm-agent-dlq",
    });
    new sqs.Queue(this, "AgentQueue", {
      queueName: "helm-agent-tasks",
      deadLetterQueue: { queue: dlq, maxReceiveCount: 3 },
    });

    // SNS Topics
    new sns.Topic(this, "CostAlerts", { topicName: "helm-cost-alerts" });
    new sns.Topic(this, "FailureNotifications", {
      topicName: "helm-failure-notifications",
    });
    new sns.Topic(this, "EscalationRouting", {
      topicName: "helm-escalation-routing",
    });
  }
}
