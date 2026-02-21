import * as cdk from "aws-cdk-lib";
import * as rds from "aws-cdk-lib/aws-rds";
import * as ec2 from "aws-cdk-lib/aws-ec2";
import * as elasticache from "aws-cdk-lib/aws-elasticache";
import * as s3 from "aws-cdk-lib/aws-s3";
import * as secretsmanager from "aws-cdk-lib/aws-secretsmanager";
import { Construct } from "constructs";

export interface DatabaseStackProps extends cdk.StackProps {
  vpc: ec2.Vpc;
}

export class DatabaseStack extends cdk.Stack {
  public readonly dbInstance: rds.DatabaseInstance;
  public readonly dbSecret: secretsmanager.ISecret;

  constructor(scope: Construct, id: string, props: DatabaseStackProps) {
    super(scope, id, props);

    // RDS PostgreSQL
    this.dbInstance = new rds.DatabaseInstance(this, "HelmDb", {
      engine: rds.DatabaseInstanceEngine.postgres({
        version: rds.PostgresEngineVersion.VER_16,
      }),
      instanceType: ec2.InstanceType.of(
        ec2.InstanceClass.T3,
        ec2.InstanceSize.MICRO,
      ),
      vpc: props.vpc,
      vpcSubnets: { subnetType: ec2.SubnetType.PRIVATE_ISOLATED },
      databaseName: "helm",
      allocatedStorage: 20,
      removalPolicy: cdk.RemovalPolicy.RETAIN,
    });
    this.dbSecret = this.dbInstance.secret!;

    // ElastiCache Redis
    const redisSubnetGroup = new elasticache.CfnSubnetGroup(
      this,
      "RedisSubnets",
      {
        description: "Helm Redis subnet group",
        subnetIds: props.vpc.isolatedSubnets.map((s) => s.subnetId),
      },
    );
    new elasticache.CfnCacheCluster(this, "HelmRedis", {
      cacheNodeType: "cache.t3.micro",
      engine: "redis",
      numCacheNodes: 1,
      cacheSubnetGroupName: redisSubnetGroup.ref,
    });

    // S3 Buckets
    new s3.Bucket(this, "KnowledgeBaseBucket", {
      bucketName: cdk.Fn.sub("helm-knowledge-${AWS::AccountId}"),
      encryption: s3.BucketEncryption.S3_MANAGED,
      removalPolicy: cdk.RemovalPolicy.RETAIN,
    });
    new s3.Bucket(this, "AssetsBucket", {
      bucketName: cdk.Fn.sub("helm-assets-${AWS::AccountId}"),
      encryption: s3.BucketEncryption.S3_MANAGED,
    });
    new s3.Bucket(this, "AuditLogsBucket", {
      bucketName: cdk.Fn.sub("helm-audit-${AWS::AccountId}"),
      encryption: s3.BucketEncryption.S3_MANAGED,
      removalPolicy: cdk.RemovalPolicy.RETAIN,
    });

    // Secrets Manager for MCP credentials
    new secretsmanager.Secret(this, "McpCredentials", {
      secretName: "helm/mcp-credentials",
      description: "Per-user MCP integration credentials",
    });
  }
}
